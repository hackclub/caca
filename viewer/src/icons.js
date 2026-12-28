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
};

// A cube, for the ways to draw a body: its outline, the edges in front and
// those behind, and its three faces, each as see-through as said.
const CUBE = { outline: 'M8 1.8 13.5 4.9v6.2L8 14.2 2.5 11.1V4.9z', front: 'M2.5 4.9 8 8l5.5-3.1M8 8v6.2', behind: 'M2.5 11.1 8 8l5.5 3.1M8 8V1.8' };
const faces = (...shades) => ['M8 1.8 13.5 4.9 8 8 2.5 4.9z', 'M2.5 4.9 8 8v6.2l-5.5-3.1z', 'M13.5 4.9 8 8v6.2l5.5-3.1z']
    .map((d, k) => `<path d="${d}" fill="currentColor" opacity="${shades[k]}"/>`).join('');
const drawn = (d, extra = '') => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" ${extra}/>`;

const tools = {
    edges: SVG(faces(0.15, 0.35, 0.55) + drawn(CUBE.outline + CUBE.front)),
    shaded: SVG(faces(0.4, 0.65, 0.95)),
    wireframe: SVG(drawn(CUBE.outline + CUBE.front + CUBE.behind)),
    xray: SVG(faces(0.15, 0.2, 0.25) + drawn(CUBE.outline) + drawn(CUBE.behind, 'stroke-dasharray="1.6 1.4"')),
    move: line('M8 2v12M2 8h12M6 4l2-2 2 2M6 12l2 2 2-2M4 6 2 8l2 2M12 6l2 2-2 2'),
    rotate: line('M13 8a5 5 0 1 1-1.6-3.7M13.2 2.6v2.6h-2.6'),
    isolate: SVG(ring(4.5, '<circle cx="8" cy="8" r="1.5" fill="currentColor"/>') + '<path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'),
    reset: line('M3 3.5v3.5h3.5M3.4 7a5 5 0 1 1 .9 4.3'),
    fit: line('M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10'),
    projection: line('M8 2l5.5 3v6L8 14l-5.5-3V5zM2.5 5 8 8l5.5-3M8 8v6'),
    up: line('M8 13.5v-11M4.5 6 8 2.5 11.5 6'),
    display: SVG(ring(5.5, '<path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor"/>')),
    inspect: line('M10.2 10.2 14 14', '<circle cx="6.8" cy="6.8" r="4.3" fill="none" stroke="currentColor" stroke-width="1.3"/>'),
    full: line('M2.5 6V2.5H6M2.5 2.5 6 6M10 2.5h3.5V6M13.5 2.5 10 6M13.5 10v3.5H10M13.5 13.5 10 10M6 13.5H2.5V10M2.5 13.5 6 10'),
    exit: line('M6 2.5V6H2.5M6 6 2.5 2.5M10 2.5V6h3.5M10 6l3.5-3.5M10 13.5V10h3.5M10 10l3.5 3.5M6 13.5V10H2.5M6 10l-3.5 3.5'),
    section: line('M2.5 3.5h11v9h-11zM2.5 12.5 8 7M5.5 12.5 8 10M2.5 9 8 3.5M8 1.5v13'),
    overhang: line('M2.5 13.5h6l5-8M8.5 13.5a3 3 0 0 1 1.7-2.6'),
    explode: line('M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z'),
    list: line('M5.5 4h8M5.5 8h8M5.5 12h8', '<circle cx="2.8" cy="4" r=".9" fill="currentColor"/><circle cx="2.8" cy="8" r=".9" fill="currentColor"/><circle cx="2.8" cy="12" r=".9" fill="currentColor"/>'),
    measure: line('M2 10.5 10.5 2 14 5.5 5.5 14zM4.6 8 6 9.4M6.7 5.8 8.8 7.9M8.9 3.7l1.4 1.4'),
    fills: SVG('<path d="M2.5 2.5h11v11h-11z" fill="currentColor" opacity=".45"/>' + drawn('M2.5 2.5h11v11h-11z') + '<circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/>'),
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

// The kinds of file the Export menu saves, by their names there. A program's
// own logo is here only where its maker lets others use it, which is Rhino's;
// the rest are drawings of what the file is for (docs/theming.md says why).
const tint = (d, shade = 0.35) => `<path d="${d}" fill="currentColor" opacity="${shade}"/>`;
const dot = (x, y, r = 1.3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor"/>`;
const RHINO = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M6.823 3.103c-.1 0-.213.006-.34.017-.511.044-1.25.18-1.802.329a6.269 6.269 0 0 0-1.15.42c-.231.112-.33.178-.354.273-.023.094.028.217.16.436s.346.533.535.961c.19.428.356.97.361 1.651.006.68-.149 1.5-.245 1.962-.096.462-.133.568-.227.618-.094.05-.245.044-.525-.021-.281-.065-.69-.187-1.1-.259-.41-.072-.819-.093-1.122-.038-.304.056-.504.189-.645.369-.14.18-.224.406-.282.75A6.957 6.957 0 0 0 0 11.687c.005.317.047.49.136.584.088.094.223.109.492.054s.672-.18 1.224-.215a6.302 6.302 0 0 1 1.94.202c.685.182 1.353.49 1.95.93.598.438 1.127 1.007 1.566 1.593.438.586.787 1.189 1.004 1.541.217.353.304.455.372.42.068-.035.117-.207.145-.417a3.141 3.141 0 0 0-.02-.848 7.467 7.467 0 0 0-.32-1.365 5.617 5.617 0 0 0-.495-1.018c-.146-.247-.241-.408-.245-.51-.004-.103.085-.148.51-.315.424-.167 1.185-.457 1.958-.808.772-.351 1.556-.764 2.042-1.106.486-.341.674-.61.724-.937.05-.326-.039-.71-.16-1.076a6.93 6.93 0 0 0-.529-1.193A13.696 13.696 0 0 0 11.28 5.6a9.187 9.187 0 0 0-1.1-1.236c-.282-.255-.421-.31-.51-.29-.09.02-.131.115-.168.47-.037.356-.07.973-.144 1.559a7.468 7.468 0 0 1-.432 1.773 12.543 12.543 0 0 1-.99 1.982c-.388.64-.803 1.212-1.054 1.462-.25.25-.336.18-.477.064l-.486-.4c-.15-.125-.253-.213-.273-.293-.02-.08.045-.15.27-.448.227-.299.615-.825.96-1.478a7.75 7.75 0 0 0 .796-2.282 10.1 10.1 0 0 0 .095-2.338c-.044-.564-.124-.77-.306-.896-.137-.095-.332-.146-.638-.146zm6.48 7.034h-.012c-.084.01-.192.112-.415.294a6.86 6.86 0 0 1-1.017.7c-.458.257-1.038.507-1.51.734-.47.226-.831.429-1.004.712-.172.283-.155.648.04.85.194.204.566.246.883.259.318.013.58-.002.826.087.246.09.475.285.764.516.288.23.637.498.925.561.289.063.518-.079.766-.202.249-.124.516-.23.888-.225.371.005.847.12 1.318.37.47.248.938.63 1.184.866.247.236.272.327.245.362-.028.036-.108.018-.304-.14-.196-.157-.508-.454-.917-.688-.41-.234-.916-.404-1.4-.391-.482.013-.94.21-1.23.55-.29.34-.412.822-.546 1.164-.133.341-.28.543-.47.617-.19.074-.424.02-.703-.099-.28-.12-.604-.307-.874-.442-.269-.136-.484-.22-.62-.353-.136-.132-.195-.31-.203-.571-.01-.26.032-.6.05-.853.02-.25.018-.413-.038-.56a1.079 1.079 0 0 0-.232-.35c-.07-.07-.099-.075-.113-.058-.014.017-.012.058.01.158.023.1.067.26.05.581-.019.321-.098.803-.16 1.17-.062.366-.107.618-.02.808.087.191.306.322.707.54.4.22.982.527 1.518.855.537.327 1.027.673 1.562 1.089.534.415 1.112.9 1.5 1.238.39.339.588.532.742.59.154.059.264-.018.307-.138.044-.12.023-.285-.014-.429a1.174 1.174 0 0 0-.24-.46 4.92 4.92 0 0 0-.68-.704c-.287-.243-.614-.463-.803-.614-.19-.151-.242-.233-.212-.259.03-.026.14.004.302.108.162.103.375.28.612.459.237.178.499.356.733.584.235.228.443.506.583.706.14.201.214.324.294.372.08.049.165.022.277-.05a3.03 3.03 0 0 0 .426-.355c.178-.169.398-.393.551-.633.154-.24.242-.496.299-.772.056-.276.08-.572.247-.862.167-.29.476-.574.994-1.025.518-.451 1.244-1.07 1.891-1.664.648-.595 1.216-1.165 1.696-1.802.479-.638.87-1.342 1.067-1.743.199-.4.205-.498.14-.526-.063-.027-.198.015-.61.313-.414.297-1.106.849-1.886 1.43-.781.58-1.65 1.19-2.336 1.569-.686.378-1.19.524-1.55.562-.361.037-.58-.034-.724-.11-.143-.077-.21-.158-.224-.241-.013-.084.03-.17.135-.275.106-.106.277-.232.447-.392.17-.16.338-.354.468-.556.13-.202.22-.411.261-.592.042-.181.034-.333-.04-.376-.074-.043-.215.023-.376.11-.162.086-.343.192-.593.3a2.683 2.683 0 0 1-.92.235 1.626 1.626 0 0 1-1.088-.313c-.343-.26-.635-.71-.866-1.147-.23-.438-.398-.865-.512-1.12-.108-.242-.168-.33-.246-.33zm-2.215 4.075a.422.422 0 0 0-.294.115c-.094.086-.145.2-.034.338.112.137.385.297.636.469.252.172.481.357.666.42.184.064.323.006.402-.096.08-.102.1-.247-.003-.404-.103-.157-.327-.325-.564-.481-.238-.157-.488-.302-.681-.346a.574.574 0 0 0-.128-.015zm.252.208c.025 0 .053.003.083.01.118.026.272.115.418.211.145.096.283.2.333.289.05.089.014.163-.048.216a.255.255 0 0 1-.247.053c-.1-.031-.216-.126-.36-.219-.145-.093-.319-.184-.387-.268-.068-.084-.031-.162.029-.218a.26.26 0 0 1 .18-.074zm4.778 3.728c.211-.008.42.06.602.24.183.178.34.467.383.732.042.265-.03.505-.125.692a1.58 1.58 0 0 1-.289.397c-.074.074-.109.095-.14.095h-.003c-.033-.001-.062-.023-.208-.171a7.39 7.39 0 0 1-.573-.642c-.165-.22-.232-.383-.263-.568-.032-.185-.027-.39.082-.536.109-.146.323-.23.534-.239zm.093 1.111a.258.258 0 0 0-.153.046c-.058.041-.105.113-.093.185.012.073.085.146.174.255.089.11.195.255.264.335.068.08.1.093.127.091.029-.002.054-.018.086-.048a.349.349 0 0 0 .094-.157.518.518 0 0 0 .002-.316.668.668 0 0 0-.218-.282.476.476 0 0 0-.283-.109z"/></svg>';
const exports = {
    // Steps, for its name.
    step: SVG(tint('M2 13.5V10h4V6.5h4V3h4v10.5z') + drawn('M2 13.5V10h4V6.5h4V3h4v10.5z')),
    // A surface and the lines it is drawn with.
    iges: SVG(tint('M1.8 11.5C3 6 5.5 3.5 9 3L14.2 7.5C10.5 8 8 10 7 14z', 0.25) + drawn('M1.8 11.5C3 6 5.5 3.5 9 3L14.2 7.5C10.5 8 8 10 7 14zM4.4 12.7C5.5 8 8 5.7 11.6 5.2M4.2 6.3 9.5 9.6')),
    // A solid.
    x_b: SVG(faces(0.15, 0.35, 0.6) + drawn(CUBE.outline + CUBE.front)),
    // One part: a bracket with a hole.
    sldprt: SVG(tint('M2.5 2.5h4v7h7v4h-11z') + drawn('M2.5 2.5h4v7h7v4h-11z') + dot(4.5, 11.5, 1.1)),
    // Two bodies joined.
    f3d: SVG(tint('M6 6h4v4H6z', 0.8) + drawn('M2 2h8v8H2zM6 6h8v8H6z')),
    // A pair of compasses.
    fcstd: line('M7.3 5 3.5 13.5M8.7 5l3.8 8.5M4.8 10.5c2 1.3 4.4 1.3 6.4 0', dot(8, 3.3, 1.8)),
    // McNeel's logo for Rhino, as Simple Icons 16.42.0 has it, in the text's
    // colour and with nothing else changed.
    '3dm': RHINO,
    // Built by hand, block on block.
    solidcraft: SVG(tint('M5 2.5h6V8H5z', 0.6) + tint('M2 8h6v5.5H2zM8 8h6v5.5H8z', 0.2) + drawn('M5 2.5h6V8H5zM2 8h6v5.5H2zM8 8h6v5.5H8z')),
    // A body in a camera's view, as in AR.
    usdz: SVG(drawn('M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3', 'stroke-linecap="round"') + tint('M8 4.7 11 6.4 8 8 5 6.4z', 0.25) + tint('M5 6.4 8 8v3.3L5 9.6z', 0.5) + tint('M11 6.4 8 8v3.3l3-1.7z', 0.9)),
    // A printer's nozzle over its layers.
    '3mf': SVG(tint('M5 1.5h6v3L8.8 7H7.2L5 4.5z', 0.6) + drawn('M5 1.5h6v3L8.8 7H7.2L5 4.5zM4 9.5h8M2.5 11.7h11M2.5 14h11', 'stroke-linecap="round"')),
    // Triangles.
    stl: SVG(tint('M1.5 12.5 4.8 4 8 12.5zM8 12.5 11.2 4l3.3 8.5z', 0.45) + drawn('M4.8 4h6.4l3.3 8.5h-13zL8 12.5 11.2 4')),
};

export function iconSet(own = {}) {
    return Object.fromEntries(Object.entries({ steps, tree, tools, play, files, exports }).map(([group, set]) => [group, { ...set, ...own[group] }]));
}
