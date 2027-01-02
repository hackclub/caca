import { button, decorate, el } from '../dom.js';
import { layerColour } from './colours.js';
import { compileBoard, compileHoles, compileItems } from './compile.js';
import { selectionFilter } from './filter.js';
import { gridOf } from './grid.js';
import { growing } from '../grow.js';
import { holdOut, moveEye } from '../icon-motion.js';
import { viewKeys } from './keys.js';
import { layerTitle, listOrder, nextCopper } from './layers.js';
import { emptyBounds, hasArea, shapeBounds } from './model.js';
import { describe, inOrder, mm, plural, ruler, searchList, tabbed, toggle } from './parts.js';
import { BoardPicker, snapPoint } from './pick.js';
import { BoardCanvas } from './render.js';
import { MOVING, space } from './space.js';

// A board, layer over layer: which show, and what is on them. It goes by how KiCad's
// own editor does it: every layer shows, the active one is on top, filled areas are
// see-through, and a filter says what a click can pick. Clicking copper lights up
// everything it is joined to.

const DRAWN = new Set(['copper', 'silk', 'edge']);

// How solid KiCad draws filled areas, until it is told otherwise.
const POURS = 0.6;

// The layers of one side alone, as an interactive BOM shows them: its silkscreen and
// copper, and the outline.
export function fromSide(board, side) {
    return board.layers.map((layer) => layer.kind === 'edge' || (DRAWN.has(layer.kind) && layer.side === side));
}

function boundsOf(board) {
    if (hasArea(board.bounds)) return board.bounds;
    const all = emptyBounds();
    for (const item of board.items) shapeBounds(item.shape, all);
    return hasArea(all) ? all : { minX: 0, minY: 0, maxX: 10, maxY: 10 };
}

// How big the board is, along the middle of its outline as KiCad measures it.
function sizeOf(board) {
    const all = emptyBounds();
    for (const { layer, shape } of board.items) if (board.layers[layer].kind === 'edge') shapeBounds({ ...shape, w: 0 }, all);
    return hasArea(all) ? `${Number((all.maxX - all.minX).toFixed(1))} × ${Number((all.maxY - all.minY).toFixed(1))} mm` : null;
}

function partBounds(board, part) {
    const own = board.parts[part]?.bbox;
    if (own && hasArea(own)) return own;
    const all = emptyBounds();
    for (const item of board.items) if (item.part === part) shapeBounds(item.shape, all);
    return hasArea(all) ? all : null;
}

const group = (list) => {
    const at = new Map();
    list.forEach((value, k) => { if (value !== undefined) (at.get(value) ?? at.set(value, []).get(value)).push(k); });
    return at;
};

// `bySide` shows one side of the board at a time.
export function boardPane(host, { board, measures = true, bySide = false, colours, icons, connect, onPart = () => {}, signal }) {
    const canvas = el('canvas', 'cad-board-canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'The board');
    const side = el('aside', 'cad-browser cad-board-side');
    side.setAttribute('aria-label', 'Board');
    const panels = el('div', 'cad-panels');
    const [info, measuring] = ['Selected', 'Measure'].map((label) => {
        const panel = el('div', 'cad-dialog');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', label);
        panel.hidden = true;
        panels.append(panel);
        growing(panel, { signal });
        return panel;
    });
    host.append(canvas, side, panels);

    const whole = compileBoard(board);
    const drawn = board.layers.map((layer, k) => whole.layers[k].count > 0 || whole.rules.some(({ layers }) => layers.includes(k)));
    let fills = true;
    let pours = POURS;
    let flipped = false;
    let visible = board.layers.map(() => true);
    // The active layer, on top of the others, and what becomes of those.
    let top = -1;
    let inactive = 'normal';
    let selected = null;
    let selection = null;
    // What touches what, for a board whose files don't name its nets.
    let joined = null;
    const surface = new BoardCanvas(canvas, board, whole, colours);
    const picker = new BoardPicker(board);
    const bounds = boundsOf(board);
    const holesShown = () => board.layers.some((layer, k) => visible[k] && (layer.kind === 'copper' || layer.kind === 'edge')) || !board.layers.length;
    // (Worked out when first asked for: each is a walk over the whole board.)
    let kept = null;
    const by = (what) => {
        kept ??= {};
        kept[what] ??= { items: group(board.items.map((item) => item[what])), holes: group(board.holes.map((hole) => hole[what])) };
        return kept[what];
    };
    const solid = () => (fills ? pours : 0);

    const pickAt = (x, y, view) => picker.pick(x, y, {
        pixel: 1 / view.zoom, visible, top, alone: inactive !== 'normal', pours: solid() > 0, holes: holesShown(),
        room: { width: surface.width / view.zoom, height: surface.height / view.zoom }, allows: filter.allows,
    });

    const ground = space(canvas, {
        signal,
        side,
        look: () => ({
            surface,
            bounds,
            flipped,
            background: colours.backdrop,
            draw(view) {
                surface.render({ view, visible, top, inactive, pours: solid(), holes: holesShown(), selection, measure: tape.points, grid: grid.size });
            },
        }),
        click(x, y, view) {
            if (tape.on) { tape.click(snapPoint(board, visible, x, y, 8 / view.zoom)); return; }
            const { pick, refused } = pickAt(x, y, view);
            filter.flash(refused);
            choose(pick);
        },
    });
    const grid = gridOf('board', icons, () => ground.request());
    const filter = selectionFilter(board, () => ground.request());
    const tape = ruler(measuring, () => { rule.set(tape.on); canvas.classList.toggle('is-measuring', tape.on); ground.request(); });

    // ---- what is selected ----

    const nameOf = (part) => board.parts[part]?.ref || `Part ${part + 1}`;

    // The pads some copper reaches, by part.
    function padsOf({ items, holes }) {
        const pads = new Map();
        const add = (part, pad) => {
            if (part === undefined) return;
            if (!pads.has(part)) pads.set(part, new Set());
            if (pad) pads.get(part).add(pad);
        };
        for (const k of items) if (board.items[k].kind === 'pad') add(board.items[k].part, board.items[k].pad);
        for (const k of holes) if (!board.holes[k].via) add(board.holes[k].part, board.holes[k].pad);
        return [...pads].sort(([a], [b]) => inOrder(nameOf(a), nameOf(b))).map(([part, numbers]) => ({
            name: nameOf(part),
            note: numbers.size ? `${numbers.size === 1 ? 'pad' : 'pads'} ${[...numbers].sort(inOrder).join(', ')}` : '',
            pick: () => { choose({ part }); look(part); },
        }));
    }

    const indices = (list, test) => list.flatMap((one, k) => (test(one, k) ? [k] : []));

    // What lights up for a pick, as { lit, parts, hole, item, copper, net }: a part, all that a piece of copper is joined
    // to, or the thing alone. `net` is its number, or true for what connect.js found.
    function reached(pick) {
        const parts = pick.parts ?? (pick.part === undefined ? null : [pick.part]);
        if (parts) return { parts, lit: { items: parts.flatMap((k) => by('part').items.get(k) ?? []), holes: parts.flatMap((k) => by('part').holes.get(k) ?? []) } };
        const hole = 'hole' in pick ? board.holes[pick.hole] : null;
        const item = 'item' in pick ? board.items[pick.item] : null;
        const copper = hole ? hole.plated : item?.kind === 'pad' || board.layers[item?.layer]?.kind === 'copper';
        const net = pick.net ?? (copper ? (hole ?? item).net : undefined);
        if (net !== undefined) return { hole, item, copper, net, lit: { items: by('net').items.get(net) ?? [], holes: by('net').holes.get(net) ?? [] } };
        const whichGroup = copper && joined ? (hole ? joined.holeGroup[pick.hole] : joined.group[pick.item]) : -1;
        if (whichGroup >= 0) return { hole, item, copper, net: true, lit: { items: indices(board.items, (one, k) => joined.group[k] === whichGroup), holes: indices(board.holes, (one, k) => joined.holeGroup[k] === whichGroup) } };
        const thing = (hole ?? item).thing;
        return { hole, item, copper, lit: thing !== undefined ? { items: picker.shapesOf(thing), holes: picker.holesOf(thing) } : { items: item ? [pick.item] : [], holes: hole ? [pick.hole] : [] } };
    }

    // What lights up for a pick, and what the panel says of it.
    function about(pick) {
        if (pick.rule !== undefined) {
            const { name, layers, bars } = board.rules[pick.rule];
            return { lit: { items: [], holes: [] }, says: { title: 'Rule area', detail: name, facts: [['Keeps out', bars.join(', ')], ['Layers', layers.map((k) => layerTitle(board.layers[k])).join(', ')]] } };
        }
        const { lit, parts, hole, item, copper, net } = reached(pick);
        if (parts) {
            if (parts.length > 1) return { lit, says: null };
            const { value, footprint, side: on, x, y, rotation, props = [] } = board.parts[parts[0]];
            return {
                lit,
                says: {
                    title: nameOf(parts[0]),
                    detail: value,
                    facts: [['Value', value], ['Footprint', footprint], ['Side', on === 'bottom' ? 'Bottom' : 'Top'],
                        ['Position', measures && `${mm(x)}, ${mm(y)}`], ['Turned', rotation ? `${Number(rotation.toFixed(2))}°` : null], ...props],
                },
            };
        }

        const layer = item && board.layers[item.layer];
        const width = item?.shape.t === 'line' && item.shape.w > 0 && item.kind !== 'text' && measures ? mm(item.shape.w, 3) : null;
        const facts = [];
        let title;
        if (hole) {
            title = hole.via ? 'Via' : `${hole.plated ? 'Plated' : 'Unplated'} ${hole.x2 === undefined ? 'hole' : 'slot'}`;
            if (measures) facts.push([hole.x2 === undefined ? 'Hole' : 'Slot', mm(hole.r * 2, 3)], ['Across', hole.reach && mm(hole.reach * 2, 3)]);
        } else if (item) {
            title = { pad: 'Pad', track: 'Track', via: 'Via', zone: 'Filled area', text: 'Text', dimension: 'Dimension' }[item.kind] ?? 'Drawing';
            facts.push(['Says', board.things?.[item.thing]?.text], ['Layer', layerTitle(layer)], ['Width', width], ['File', layer.label !== layer.name && layer.label]);
        }
        const part = (hole ?? item)?.part;
        if (part !== undefined) facts.unshift(['Part', [nameOf(part), (hole ?? item)?.pad].filter(Boolean).join(' pad ')]);

        if (net === undefined) {
            if (copper && !joined) {
                connect().then((found) => { joined = found; if (selected === pick) choose(pick); }, () => {});
                return { lit, says: { title, facts, note: "Working out what it's joined to…" } };
            }
            return { lit, says: { title, facts } };
        }
        if (typeof net === 'number') {
            const vias = lit.holes.filter((k) => board.holes[k].via).length;
            const tracks = lit.items.filter((k) => board.items[k].kind === 'track').length;
            facts.push(['Net', title && board.nets[net]], ['Made of', [tracks && plural(tracks, 'track'), vias && plural(vias, 'via')].filter(Boolean).join(', ')]);
            return { lit, says: { title: title ?? board.nets[net], detail: title ? '' : 'Net', facts, lists: [{ title: 'Joins', rows: padsOf(lit) }] } };
        }
        const layers = new Set(lit.items.map((k) => board.items[k].layer)).size;
        facts.push(['Joined to', `${plural(lit.items.length + lit.holes.length - 1, 'other shape')} on ${plural(layers, 'layer')}`]);
        return { lit, says: { title, facts, lists: [{ title: 'Joins', rows: padsOf(lit) }] } };
    }

    function choose(pick, { tell = true } = {}) {
        selected = pick;
        info.hidden = true;
        selection = null;
        let part;
        if (pick) {
            const { lit, says } = about(pick);
            const perLayer = board.layers.map(() => []);
            for (const k of lit.items) perLayer[board.items[k].layer].push(k);
            selection = {
                layers: perLayer.map((list) => (list.length ? compileItems(board.items, list) : null)),
                holes: lit.holes.length ? compileHoles(lit.holes.map((k) => board.holes[k])) : null,
                rule: whole.rules[pick.rule]?.path,
            };
            if (says) describe(info, says, () => choose(null));
            part = pick.part ?? ('item' in pick ? board.items[pick.item].part : 'hole' in pick ? board.holes[pick.hole].part : undefined);
        }
        lists.parts?.mark(pick?.part ?? null);
        lists.nets?.mark(pick?.net ?? null);
        if (tell) onPart(part ?? null);
        ground.request();
    }
    const look = (part) => { const box = partBounds(board, part); if (box) ground.zoomTo(box, 0.32); };

    // ---- the list ----

    const lists = {};
    const rows = [];

    function sync() {
        for (const { row, line, bulb, words, name, k } of rows) {
            row.classList.toggle('is-off', !visible[k]);
            line.classList.toggle('is-selected', k === top);
            if (k === top) words.setAttribute('aria-current', 'true'); else words.removeAttribute('aria-current');
            bulb.setAttribute('aria-pressed', String(visible[k]));
            bulb.title = `${visible[k] ? 'Hide' : 'Show'} ${name}`;
            bulb.setAttribute('aria-label', bulb.title);
        }
        ground.request();
    }

    function activate(k) {
        top = k;
        visible = visible.map((on, i) => on || i === k);
        sync();
    }

    function layerList(body) {
        const list = el('ul', 'cad-tree');
        for (const k of listOrder(board.layers)) {
            const layer = board.layers[k];
            if (!drawn[k]) continue;
            const name = layerTitle(layer);
            const row = el('li', 'cad-node is-leaf');
            const line = el('div', 'cad-row cad-board-layer');
            const bulb = button('cad-bulb', icons.tree.bulb, '');
            bulb.addEventListener('click', () => { visible = visible.map((on, i) => (i === k ? !on : on)); moveEye(bulb, sync); });
            const swatch = el('span', 'cad-swatch');
            const words = el('button', 'cad-name cad-board-only', name);
            words.type = 'button';
            const key = { 'F.Cu': ' (Page Up)', 'B.Cu': ' (Page Down)' }[layer.name] ?? '';
            words.title = [`Bring ${name} to the top${key}`, layer.label && layer.label !== layer.name ? layer.label : layer.name].join(' · ');
            words.addEventListener('click', () => activate(k));
            line.append(bulb, swatch, words);
            row.append(line);
            list.append(row);
            rows.push({ row, line, bulb, words, name, k, swatch });
        }
        body.append(list);
        for (const note of board.notes) body.append(el('p', 'cad-note', note));
        paintSwatches();
        sync();
    }
    const paintSwatches = () => {
        for (const { swatch, k } of rows) swatch.style.background = layerColour(board.layers[k], colours).colour;
    };

    const partRows = board.parts.map((part, id) => ({ id, name: part.ref, note: part.value ?? '' })).filter(({ name }) => name).sort((a, b) => inOrder(a.name, b.name));
    const pinned = group(board.items.map((item) => (item.kind === 'pad' ? item.net : undefined)));
    const netRows = board.nets.map((name, id) => ({ id, name, note: '' })).filter(({ id, name }) => name && pinned.has(id)).sort((a, b) => inOrder(a.name, b.name));
    const listTab = (key, what, all, pick) => [`${what[0].toUpperCase()}${what.slice(1)}`, (body) => {
        lists[key] = searchList({ rows: all, what, pick });
        body.append(lists[key].box);
    }];
    const title = el('div', 'cad-pane-title cad-board-title', 'Board');
    side.append(title, tabbed([
        ['Layers', layerList],
        ...(partRows.length ? [listTab('parts', 'parts', partRows, ({ id }) => { choose({ part: id }); look(id); })] : []),
        ...(netRows.length ? [listTab('nets', 'nets', netRows, ({ id }) => choose({ net: id }))] : []),
    ]));

    // How the layers are drawn, and what can be picked, whichever list is open.
    const looks = el('div', 'cad-board-looks');
    const hasPours = board.items.some((item) => item.kind === 'zone');
    const slider = el('input', 'cad-slider');
    // (For H.)
    let nextWay = null;
    if (hasPours) {
        Object.assign(slider, { type: 'range', min: '0', max: '100', value: String(POURS * 100), title: 'How solid the filled areas are' });
        slider.addEventListener('input', () => { pours = Number(slider.value) / 100; ground.request(); });
        const row = el('label', 'cad-board-look');
        row.append(el('span', '', 'Zones'), slider);
        looks.append(row);
    }
    if (drawn.filter(Boolean).length > 1) {
        const row = el('div', 'cad-board-look');
        const ways = el('span', 'cad-board-pair');
        ways.setAttribute('role', 'group');
        ways.setAttribute('aria-label', 'Inactive layers');
        const all = {
            normal: ['Normal', 'Show every layer as it is', icons.tools.layersNormal],
            dim: ['Dim', 'Dim every layer but the active one', icons.tools.layersDim],
            hide: ['Hide', 'Show only the active layer', icons.tools.layersHide],
        };
        const choices = Object.entries(all).map(([way, [words, title, icon]]) => {
            const one = toggle('', `${words}: ${title[0].toLowerCase()}${title.slice(1)} (H for the next)`, () => turn(way));
            one.node.append(Object.assign(el('span', 'cad-icon'), { innerHTML: icon }));
            one.node.setAttribute('aria-label', words);
            one.node.setAttribute('aria-keyshortcuts', 'H');
            return [way, one];
        });
        nextWay = () => { const ways = Object.keys(all); turn(ways[(ways.indexOf(inactive) + 1) % ways.length]); };
        const turn = (way) => {
            inactive = way;
            for (const [other, { set }] of choices) set(other === way);
            ground.request();
        };
        for (const [way, { node, set }] of choices) { set(way === inactive); ways.append(node); }
        row.append(el('span', '', 'Inactive'), ways);
        looks.append(row);
    }
    looks.append(grid.look);
    side.append(looks);
    if (filter.box) {
        filter.box.open = host.clientWidth > 720;
        side.append(filter.box);
    }

    // ---- the toolbar ----

    const sides = { top: null, bottom: null };
    function see(from) {
        flipped = from === 'bottom';
        sides.top?.set(!flipped);
        sides.bottom?.set(flipped);
        canvas.setAttribute('aria-label', flipped ? 'The board from below' : 'The board from above');
        // That side comes to the top with its copper, or what it has in its place.
        const own = listOrder(board.layers).filter((k) => drawn[k] && board.layers[k].side === from);
        top = own.find((k) => board.layers[k].kind === 'copper') ?? own[0] ?? top;
        if (bySide) visible = fromSide(board, from);
        sync();
        ground.turn();
    }
    const has = (from) => board.layers.some((layer, k) => layer.side === from && DRAWN.has(layer.kind) && drawn[k]);
    const tools = [];
    if (has('top') && has('bottom')) {
        sides.top = toggle('Top', 'From above', () => see('top'));
        sides.bottom = toggle('Bottom', 'From below, mirrored as it would be in your hand', () => see('bottom'));
        const pair = el('span', 'cad-board-pair');
        pair.append(sides.top.node, sides.bottom.node);
        tools.push(pair);
    }
    if (hasPours) {
        const pour = toggle('Fills', 'Show or hide the filled areas of copper', (on) => {
            fills = on;
            slider.disabled = !on;
            pour.set(on);
            ground.request();
        });
        pour.set(true);
        tools.push(decorate(pour.node, icons.tools.fills));
    }
    tools.push(grid.tool);
    const rule = toggle('Measure', 'Measure between two points (M)', (on) => tape.turn(on));
    if (measures) tools.push(decorate(rule.node, icons.tools.measure, 'M'));
    const fit = el('button', 'cad-tool', 'Fit');
    fit.type = 'button';
    fit.title = 'Fit the board to the view (F)';
    const fitAll = () => { ground.fit(true); holdOut(fit, ground.isEasing); };
    fit.addEventListener('click', fitAll);
    tools.push(decorate(fit, icons.tools.fit));

    if (sides.top) see('top');
    else {
        const first = listOrder(board.layers).filter((k) => drawn[k]);
        top = first.find((k) => board.layers[k].kind === 'copper') ?? first[0] ?? -1;
        sync();
    }

    // ---- the keys ----

    // An interactive BOM shows a side and not a layer.
    const copperOn = (side) => {
        if (bySide) return sides[side] ? () => see(side) : null;
        const k = board.layers.findIndex((layer, i) => layer.name === (side === 'top' ? 'F.Cu' : 'B.Cu') && drawn[i]);
        return k < 0 ? null : () => activate(k);
    };
    const what = bySide ? 'side' : 'copper';
    const [near, far] = [copperOn('top'), copperOn('bottom')];
    const step = (by) => () => {
        const k = nextCopper(board.layers, top, by, (one) => visible[one] && drawn[one]);
        if (k >= 0) activate(k);
    };
    const onNear = () => (bySide ? !flipped : board.layers[top]?.name === 'F.Cu');
    const light = () => {
        const at = ground.under();
        const pick = at && pickAt(at.x, at.y, at.view).pick;
        const net = pick && (pick.net ?? board.items[pick.item]?.net ?? board.holes[pick.hole]?.net);
        choose(typeof net === 'number' ? { net } : null);
    };
    const keys = [
        {
            title: bySide ? 'Sides' : 'Layers',
            keys: {
                ...(near && { 'Page Up': [`Top ${what}`, near] }),
                ...(far && { 'Page Down': [`Bottom ${what}`, far] }),
                ...(near && far && { V: [`Between top and bottom ${what}`, () => (onNear() ? far : near)()] }),
                ...(!bySide && { '+': ['Next copper layer', step(1)], '-': ['Copper layer before', step(-1)] }),
                ...(nextWay && { H: ['Inactive layers: normal, dim or hide', nextWay] }),
            },
        },
        viewKeys(ground, grid, fitAll),
        {
            title: 'Nets',
            keys: {
                ...(board.nets.some(Boolean) && { '`': ['Light up the net under the pointer', light] }),
                '~': ['Let go of what is lit up', () => choose(null)],
            },
        },
    ];

    return {
        tools,
        keys,
        mouse: { Click: ['Select what is there'], ...MOVING },
        summary: [
            plural(board.layers.filter((layer, k) => layer.kind === 'copper' && whole.layers[k].count).length, 'copper layer'),
            partRows.length && plural(partRows.length, 'part'),
            measures && sizeOf(board),
        ].filter((words) => words && !words.startsWith('0 ')).join(' · '),
        repaint() { paintSwatches(); ground.request(); },
        // Lights up parts picked somewhere else, such as in a parts list.
        light(parts) { choose(parts.length ? { parts } : null, { tell: false }); if (parts.length === 1) look(parts[0]); },
        measure: measures && (() => tape.turn(!tape.on)),
        escape() {
            if (tape.on) tape.turn(false);
            else if (selected) choose(null);
            else return false;
            return true;
        },
    };
}
