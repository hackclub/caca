import { decorate, el } from '../dom.js';
import { caretOf, unfold } from '../tree.js';
import { compileSheet } from './compile.js';
import { gridOf } from './grid.js';
import { growing } from '../grow.js';
import { holdOut } from '../icon-motion.js';
import { viewKeys } from './keys.js';
import { emptyBounds, hasArea, shapeBounds } from './model.js';
import { describe, inOrder, plural, ruler, searchList, tabbed, toggle } from './parts.js';
import { pickSheet, pickSheetNet } from './pick.js';
import { SheetCanvas } from './render.js';
import { MOVING, space } from './space.js';

// A schematic, a sheet at a time. Clicking a wire or a pin follows its net, on
// every sheet it reaches, and clicking a sheet's box opens that sheet.

function boundsOf(sheet) {
    if (sheet.paper) return { minX: 0, minY: 0, maxX: sheet.paper.width, maxY: sheet.paper.height };
    if (hasArea(sheet.bounds)) return sheet.bounds;
    const all = emptyBounds();
    for (const { shape } of sheet.shapes) shapeBounds(shape, all);
    return hasArea(all) ? all : { minX: 0, minY: 0, maxX: 100, maxY: 100 };
}

// The top sheets, each with the sheets placed on it in `under`, and so on down.
export function inTree(sheets) {
    const seen = new Set();
    const walk = (parent) => sheets.flatMap((sheet, k) => {
        if (sheet.parent !== parent || seen.has(k)) return [];
        seen.add(k);
        return [{ k, under: walk(k) }];
    });
    const top = walk(-1);
    sheets.forEach((sheet, k) => { if (!seen.has(k)) top.push({ k, under: [] }); });
    return top;
}

export function sheetPane(host, { schematic, colours, icons, signal }) {
    const { sheets, nets } = schematic;
    const canvas = el('canvas', 'cad-board-canvas');
    canvas.setAttribute('role', 'img');
    const side = el('aside', 'cad-browser cad-board-side');
    side.setAttribute('aria-label', 'Schematic');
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

    let at = 0;
    let surface = null;
    let bounds = null;
    // { symbol } on this sheet, or { net } on all of them.
    let selected = null;
    let highlight = null;
    const made = new Map();
    function surfaceOf(k) {
        const sheet = sheets[k];
        if (!made.has(k)) made.set(k, compileSheet(sheet));
        return new SheetCanvas(canvas, made.get(k), sheet.paper && boundsOf(sheet), sheet.links.map((link) => link.bbox), colours);
    }
    surface = surfaceOf(0);
    bounds = boundsOf(sheets[0]);

    const ground = space(canvas, {
        signal,
        side,
        look: () => ({
            surface,
            bounds,
            flipped: false,
            background: surface.paper ? colours.desk : colours.paper,
            draw(view) {
                const symbol = selected?.symbol === undefined ? null : sheets[at].symbols[selected.symbol];
                surface.render({ view, highlight, boxes: symbol ? [symbol.bbox] : [], measure: tape.points, grid: grid.size });
            },
        }),
        click(x, y, view) {
            if (tape.on) { tape.click({ x, y }); return; }
            const net = pickSheetNet(sheets[at], x, y, Math.max(0.3, 4 / view.zoom));
            if (net !== null) { choose({ net }); return; }
            const { link, symbol } = pickSheet(sheets[at], x, y, 2 / view.zoom);
            if (link && symbol === null) open(link.sheet);
            else choose(symbol === null ? null : { symbol });
        },
    });
    const grid = gridOf('sheet', icons, () => ground.request());
    const tape = ruler(measuring, () => { rule.set(tape.on); canvas.classList.toggle('is-measuring', tape.on); ground.request(); });

    const lists = {};
    const rows = new Map();

    function open(k, then = null) {
        const net = selected?.net;
        if (k !== at) {
            at = k;
            surface = surfaceOf(k);
            bounds = boundsOf(sheets[k]);
            tape.turn(false);
            ground.renew();
        }
        for (const [other, { row, words }] of rows) {
            row.classList.toggle('is-selected', other === k);
            if (other === k) words.setAttribute('aria-current', 'true'); else words.removeAttribute('aria-current');
        }
        if (rows.has(k)) unfold(rows.get(k).row);
        up.hidden = sheets[k].parent < 0;
        canvas.setAttribute('aria-label', `The sheet ${sheets[k].name}`);
        // A net stays lit from sheet to sheet.
        choose(then ?? (net === undefined ? null : { net }));
    }

    const symbolOf = (sheet, k) => sheets[sheet].symbols[k];
    function goTo(sheet, symbol) {
        open(sheet, { symbol });
        const box = symbolOf(sheet, symbol)?.bbox;
        if (box && hasArea(box)) ground.zoomTo(box, 0.36);
    }

    function aboutNet(net) {
        const pins = [];
        const reached = new Set();
        sheets.forEach((sheet, k) => {
            if (sheet.shapes.some((shape) => shape.net === net)) reached.add(k);
            for (const pin of sheet.pins) if (pin.net === net) { reached.add(k); pins.push({ ...pin, sheet: k, ref: symbolOf(k, pin.part)?.ref ?? '' }); }
        });
        // (KiCad's symbols for power and the like have a # in front.)
        const real = pins.filter(({ ref }) => !ref.startsWith('#')).sort((a, b) => inOrder(a.ref, b.ref) || inOrder(a.number, b.number));
        return {
            title: nets[net],
            detail: 'Net',
            facts: [['Pins', String(real.length)]],
            lists: [
                { title: 'Joins', rows: real.map((pin) => ({ name: `${pin.ref} pin ${pin.number}`, note: [pin.name !== '~' && pin.name, pin.sheet !== at && sheets[pin.sheet].name].filter(Boolean).join(' · '), pick: () => goTo(pin.sheet, pin.part) })) },
                { title: 'On sheets', rows: reached.size > 1 ? [...reached].map((k) => ({ name: sheets[k].name, note: k === at ? 'this one' : '', pick: () => open(k) })) : [] },
            ],
        };
    }

    function aboutSymbol(k) {
        const { ref, value, props = [] } = symbolOf(at, k);
        const pins = sheets[at].pins.filter((pin) => pin.part === k).sort((a, b) => inOrder(a.number, b.number));
        return {
            title: ref || 'Symbol',
            detail: value,
            facts: [['Value', value], ...props.filter(([name]) => name !== 'Reference' && name !== 'Value')],
            lists: [{
                title: 'Pins',
                rows: pins.map((pin) => ({ name: [pin.number, pin.name !== '~' && pin.name].filter(Boolean).join(' '), note: pin.net === undefined ? 'not joined' : nets[pin.net], pick: pin.net === undefined ? null : () => choose({ net: pin.net }) })),
            }],
        };
    }

    function choose(pick) {
        selected = pick;
        highlight = null;
        info.hidden = true;
        if (pick) {
            const net = pick.net !== undefined;
            if (net) {
                const lit = new Set();
                sheets[at].shapes.forEach((shape, k) => { if (shape.net === pick.net) lit.add(k); });
                highlight = lit.size ? compileSheet(sheets[at], lit) : null;
            }
            describe(info, net ? aboutNet(pick.net) : aboutSymbol(pick.symbol), () => choose(null));
        }
        lists.symbols?.mark(pick?.symbol === undefined ? null : `${at}/${pick.symbol}`);
        lists.nets?.mark(pick?.net ?? null);
        ground.request();
    }

    // ---- the list ----

    function sheetList(body) {
        const fill = (list, nodes) => {
            for (const { k, under } of nodes) {
                const { name } = sheets[k];
                const item = el('li', 'cad-node');
                const row = el('div', 'cad-row');
                const words = el('button', 'cad-name cad-board-only', name);
                words.type = 'button';
                words.title = name;
                words.addEventListener('click', () => open(k));
                row.append(caretOf(item, name, icons.tree.caret), words);
                item.append(row);
                if (under.length) item.append(fill(el('ul', 'cad-children'), under));
                else item.classList.add('is-leaf');
                rows.set(k, { row, words });
                list.append(item);
            }
            return list;
        };
        body.append(fill(el('ul', 'cad-tree'), inTree(sheets)));
        for (const note of schematic.notes) body.append(el('p', 'cad-note', note));
    }
    const symbolRows = sheets.flatMap((sheet, k) => sheet.symbols.map((symbol, n) => ({ id: `${k}/${n}`, name: symbol.ref, note: symbol.value ?? '', go: () => goTo(k, n) })))
        .filter(({ name }) => name && !name.startsWith('#')).sort((a, b) => inOrder(a.name, b.name));
    const pinned = new Set(sheets.flatMap((sheet) => sheet.pins.map((pin) => pin.net)));
    const netRows = nets.map((name, id) => ({ id, name })).filter(({ id, name }) => pinned.has(id) && !name.startsWith('unconnected-')).sort((a, b) => inOrder(a.name, b.name));
    const chooseNet = ({ id }) => {
        choose({ net: id });
        const on = (sheet) => sheet.shapes.some((shape) => shape.net === id) || sheet.pins.some((pin) => pin.net === id);
        if (!on(sheets[at])) open(sheets.findIndex(on));
    };
    side.append(el('div', 'cad-pane-title cad-board-title', 'Schematic'), tabbed([
        ...(sheets.length > 1 ? [['Sheets', sheetList]] : []),
        ...(symbolRows.length ? [['Symbols', (body) => { lists.symbols = searchList({ rows: symbolRows, what: 'symbols', pick: (row) => row.go() }); body.append(lists.symbols.box); }]] : []),
        ...(netRows.length ? [['Nets', (body) => { lists.nets = searchList({ rows: netRows, what: 'nets', pick: chooseNet }); body.append(lists.nets.box); }]] : []),
    ]));

    const looks = el('div', 'cad-board-looks');
    looks.append(grid.look);
    side.append(looks);

    // ---- the toolbar ----

    const plain = (words, title, icon, does) => {
        const node = el('button', 'cad-tool', words);
        node.type = 'button';
        node.title = title;
        node.addEventListener('click', does);
        return decorate(node, icon);
    };
    const up = plain('Sheet above', 'Go to the sheet this one is placed on (Alt+Up)', icons.tools.up, () => open(sheets[at].parent));
    const rule = toggle('Measure', 'Measure between two points (M)', (on) => tape.turn(on));
    const fit = plain('Fit', 'Fit the sheet to the view (F)', icons.tools.fit, () => fitAll());
    const fitAll = () => { ground.fit(true); holdOut(fit, ground.isEasing); };
    open(0);

    // ---- the keys ----

    // The sheets in the order of their list, which doesn't go round.
    const order = (nodes) => nodes.flatMap(({ k, under }) => [k, ...order(under)]);
    const all = order(inTree(sheets));
    const turnTo = (by) => () => { const k = all[all.indexOf(at) + by]; if (k !== undefined) open(k); };
    const goUp = () => { if (sheets[at].parent >= 0) open(sheets[at].parent); };
    // What is on the sheet, without the paper it is on.
    const drawnBounds = () => {
        const box = emptyBounds();
        for (const { shape, role } of sheets[at].shapes) if (role !== 'frame') shapeBounds(shape, box);
        return hasArea(box) ? box : bounds;
    };
    const light = () => {
        const point = ground.under();
        const net = point && pickSheetNet(sheets[at], point.x, point.y, Math.max(0.3, 4 / point.view.zoom));
        choose(net === null ? null : { net });
    };
    const keys = [
        ...(sheets.length > 1 ? [{
            title: 'Sheets',
            keys: {
                'Page Up': ['Sheet before', turnTo(-1)],
                'Page Down': ['Sheet after', turnTo(1)],
                'Alt+Up': ['Sheet above', goUp],
                'Alt+Backspace': ['Sheet above', goUp],
            },
        }] : []),
        viewKeys(ground, grid, fitAll, ['Fit what is drawn, without the page', () => ground.zoomTo(drawnBounds(), 0.05)]),
        { title: 'Nets', keys: { '`': ['Light up the net under the pointer', light], '~': ['Let go of what is lit up', () => choose(null)] } },
    ];

    return {
        keys,
        mouse: { Click: ['Follow a net, select a symbol or open a sheet'], ...MOVING },
        tools: [up, grid.tool, decorate(rule.node, icons.tools.measure, 'M'), fit],
        summary: [sheets.length > 1 && plural(sheets.length, 'sheet'), plural(symbolRows.length, 'symbol'), netRows.length && plural(netRows.length, 'net')].filter(Boolean).join(' · '),
        repaint: () => ground.request(),
        measure: () => tape.turn(!tape.on),
        escape() {
            if (tape.on) tape.turn(false);
            else if (selected) choose(null);
            else return false;
            return true;
        },
    };
}
