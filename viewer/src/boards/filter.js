import { el } from '../dom.js';
import { foldable } from '../fold.js';
import { kindOf } from './pick.js';

// What a click can pick on a board, as KiCad's selection filter has it: its kinds, in its order, those of them this
// board has. They all start on.
const KINDS = {
    footprints: 'Footprints',
    text: 'Text',
    tracks: 'Tracks',
    vias: 'Vias',
    pads: 'Pads',
    graphics: 'Graphics',
    zones: 'Zones',
    rules: 'Rule areas',
    dimensions: 'Dimensions',
};

// The kinds of things a board has, and whether any of them is locked.
export function kindsOn({ items, holes, parts, things = [], rules = [] }) {
    const has = new Set(items.map(kindOf));
    for (const { via } of holes) has.add(via ? 'vias' : 'pads');
    if (parts.length) has.add('footprints');
    if (rules.length) has.add('rules');
    return { kinds: Object.keys(KINDS).filter((kind) => has.has(kind)), locked: [things, parts, rules].some((list) => list.some((one) => one.locked)) };
}

// The filter's boxes. `allows(kind, locked)` is true, or else the box that says no, and `flash(boxes)` points those out,
// as KiCad does after a click that only they kept from picking something. `changed()` is told of a change.
export function selectionFilter(board, changed) {
    const { kinds, locked: anyLocked } = kindsOn(board);
    const on = new Set([...kinds, 'locked']);
    const box = el('details', 'cad-board-filter');
    const grid = el('div', 'cad-board-checks');
    const inputs = new Map();
    const sync = () => {
        for (const [key, input] of inputs) input.checked = key === 'all' ? kinds.every((kind) => on.has(kind)) : on.has(key);
    };
    const check = (key, words, title, does) => {
        const label = el('label', 'cad-board-check');
        const input = el('input');
        input.type = 'checkbox';
        input.addEventListener('change', () => { does(input.checked); sync(); changed(); });
        label.append(input, el('span', '', words));
        if (title) label.title = title;
        inputs.set(key, input);
        grid.append(label);
        return label;
    };
    const turn = (key, to) => { if (to) on.add(key); else on.delete(key); };
    check('all', 'All items', '', (to) => { for (const kind of kinds) turn(kind, to); });
    if (anyLocked) check('locked', 'Locked items', 'Let locked items be selected', (to) => turn('locked', to));
    for (const kind of kinds) {
        const label = check(kind, KINDS[kind], `Right-click for only ${KINDS[kind].toLowerCase()}`, (to) => turn(kind, to));
        label.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            for (const other of kinds) turn(other, other === kind);
            sync();
            changed();
        });
    }
    box.append(el('summary', 'cad-pane-title', 'Selection filter'), grid);
    foldable(box);
    sync();
    return {
        // (One kind is no choice.)
        box: kinds.length > 1 ? box : null,
        allows: (kind, locked) => (!on.has(kind) ? kind : locked && !on.has('locked') ? 'locked' : true),
        flash(boxes) {
            for (const key of boxes) {
                const label = inputs.get(key)?.parentElement;
                if (!label) continue;
                label.classList.remove('is-flashing');
                // (Read, so that it starts again when it was still at it.)
                void label.offsetWidth;
                label.classList.add('is-flashing');
            }
        },
    };
}
