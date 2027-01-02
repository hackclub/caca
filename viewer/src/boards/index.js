import { decorate, el, reicon, relabel, showText } from '../dom.js';
import { browserEdge } from '../browser-edge.js';
import { iconSet } from '../icons.js';
import { isAsking, isTyping, movesBy } from '../keys.js';
import { shortcuts } from '../shortcuts.js';
import { boardPane } from './board.js';
import { bomTable } from './bom.js';
import { coloursOf } from './colours.js';
import { bomEdge } from './edge.js';
import { press } from './keys.js';
import { plural, toggle } from './parts.js';
import { sheetPane } from './sheet.js';

// The viewer for a circuit board: its layers, the board in 3D and its schematic,
// each when there is one, and an interactive BOM's table under them. The files are
// read in a worker (worker.js), and drawn here from the shapes boards/model.ts
// describes.


// The reader, and one answer for each question put to it.
function reader() {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const waiting = new Map();
    const fail = (error) => { for (const { reject } of waiting.values()) reject(error); waiting.clear(); };
    let id = 0;
    worker.addEventListener('message', ({ data }) => {
        const asked = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.cause) console.error(data.cause);
        if (data.error) asked?.reject(new Error(data.error)); else asked?.resolve(data.answer);
    });
    worker.addEventListener('error', (event) => { event.preventDefault(); fail(new Error("the reader couldn't start")); });
    return {
        ask: (what, files) => new Promise((resolve, reject) => {
            waiting.set(++id, { resolve, reject });
            worker.postMessage({ id, what, files });
        }),
        stop() { worker.terminate(); waiting.clear(); },
    };
}

// Puts a board's viewer in `host`, an empty element. `load(say)` gives the files,
// as { name, bytes }; `what` is how to read them (kicad, gerber or ibom), and
// `view` which of a project's two halves to show first. `models` is for the parts'
// 3D models: the page's `partModels`, and `find(path)`, which gives one's entry. The other options are
// viewer.js's. Returns { destroy() }.
export function mountBoard(host, { load, what, view = 'board', icons: given, fullPage = true, shortcutsButton, listKeys = null, starting = 'Downloading…', models, onSummary = () => {} }) {
    const icons = iconSet(given);
    const stop = new AbortController();
    const { signal } = stop;
    host.classList.add('cad-root');
    const frame = el('div', 'cad cad-board');
    const stage = el('div', 'cad-stage');
    const tools = el('div', 'cad-tools');
    const status = el('p', 'cad-status is-wide');
    status.setAttribute('role', 'status');
    const table = el('div', 'cad-bom');
    table.hidden = true;
    stage.append(status, tools);
    frame.append(stage, table);
    host.replaceChildren(frame);
    const say = (text) => { status.hidden = !text; showText(status, text); };
    say(starting);

    const work = reader();
    let gone = false;
    const handle = {
        destroy() {
            if (gone) return;
            gone = true;
            stop.abort();
            work.stop();
            document.documentElement.classList.remove('cad-locked');
            host.replaceChildren();
        },
    };

    const panes = new Map();
    let current = null;
    // Goes to the board in 3D, or back from it, where there is one.
    let openSolid = null;
    const colours = coloursOf(frame, () => { for (const pane of panes.values()) pane.repaint(); }, signal);

    // ---- full page, and keys ----

    const full = toggle('Full page', 'Fill the window (Shift+F)', (on) => setFull(on));
    function setFull(on) {
        frame.classList.toggle('is-fullpage', on);
        document.documentElement.classList.toggle('cad-locked', on);
        relabel(full.node, on ? 'Exit full page' : 'Full page');
        reicon(full.node, on ? icons.tools.exit : icons.tools.full);
        full.set(on);
    }
    decorate(full.node, icons.tools.full, 'Shift+F');
    if (fullPage) tools.append(full.node);
    const isFull = () => frame.classList.contains('is-fullpage');
    // What was last clicked doesn't keep the keys: a slider or a list of choices lets go of them once it was used. (Not
    // of someone who uses it with the keyboard.)
    let clicked = false;
    frame.addEventListener('pointerdown', () => { clicked = true; }, { capture: true, signal });
    frame.addEventListener('change', ({ target }) => { if (clicked && target.matches('select, input[type="range"]')) target.blur(); }, { signal });
    const keys = () => {
        const pane = panes.get(current);
        const measure = pane?.measure && (() => pane.measure());
        return [
            ...(pane?.keys ?? []),
            {
                title: 'Viewer',
                keys: {
                    ...(measure && { M: ['Measure', measure], 'Ctrl+Shift+M': ['Measure', measure] }),
                    ...(openSolid && current !== 'schematic' && { 'Alt+3': ['The board in 3D, and back', openSolid] }),
                    ...(fullPage && { 'Shift+F': ['Full page', () => setFull(!isFull())] }),
                    Esc: [fullPage ? 'Let go, then leave full page' : 'Let go of what is selected or measured'],
                    '?': ['Show or hide this list'],
                },
            },
            ...(listKeys ? [listKeys] : []),
            ...(pane ? [{ title: 'Mouse', keys: pane.mouse }] : []),
        ];
    };
    const help = shortcuts({ stage, tools, icon: icons.tools.keyboard, own: shortcutsButton, groups: keys, signal });
    document.addEventListener('keydown', (event) => {
        clicked = false;
        if (isTyping(event.target) || movesBy(event.target, event.key)) return;
        const isEscape = event.key === 'Escape';
        const isHelp = isAsking(event);
        if (!isEscape && fullPage && !frame.matches(':hover') && !isFull() && !(isHelp && help.on)) return;
        // (The list of shortcuts is over all the rest.)
        const escape = () => help.close() || panes.get(current)?.escape() || (isFull() && (setFull(false), true));
        if (isHelp && !event.repeat) help.toggle();
        const did = isHelp || (isEscape ? !event.repeat && escape() : press(event, keys()));
        if (!did) return;
        event.preventDefault();
        event.stopPropagation();
    }, { capture: true, signal });

    // ---- the design ----

    async function show(design) {
        const { board, schematic, bom } = design;
        const hasBoard = Boolean(board && (board.items.length || board.holes.length));
        if (!hasBoard && !schematic?.sheets.length) throw new Error('there is nothing drawn in it');
        const connect = () => work.ask('connect');
        let list = null;
        const make = {
            ...(hasBoard && {
                board: ['Board', (place) => boardPane(place, { board, measures: what !== 'ibom', bySide: what === 'ibom', colours, icons, connect, signal, onPart: (part) => list?.find(part) })],
                solid: ['3D', async (place) => (await import('./solid.js')).solidPane(place, { board, icons, models, signal })],
            }),
            ...(schematic?.sheets.length && { schematic: ['Schematic', (place) => sheetPane(place, { schematic, colours, icons, signal })] }),
        };
        const names = Object.keys(make);
        const tabs = new Map();
        const places = new Map();
        const slots = new Map();
        const switcher = el('span', 'cad-board-pair');
        async function open(name) {
            current = name;
            for (const [other, tab] of tabs) tab.set(other === name);
            for (const [other, place] of places) { place.hidden = other !== name; slots.get(other).hidden = other !== name; }
            help.again();
            if (places.has(name)) return;
            const place = el('div', 'cad-board-pane');
            const slot = el('span', 'cad-board-tools');
            places.set(name, place);
            slots.set(name, slot);
            stage.prepend(place);
            switcher.after(slot);
            say('Drawing…');
            // (So that the words show before the work starts.)
            await new Promise((resolve) => { setTimeout(resolve); });
            if (gone) return;
            try {
                const pane = await make[name][1](place);
                if (gone) return;
                panes.set(name, pane);
                signal.addEventListener('abort', browserEdge(stage, place.querySelector('.cad-board-side'), { key: 'caca-board-side-width', label: 'Width of the lists' }));
                slot.append(...pane.tools);
                help.again();
                if (pane.summary && !bom) onSummary([...panes.values()].map((one) => one.summary).filter(Boolean).join(' · '));
                say('');
            } catch (error) {
                console.error(error);
                place.replaceChildren(el('p', 'cad-status is-wide', name === 'solid' ? "Couldn't draw this in 3D. It needs WebGL, which this browser has switched off or doesn't have." : `Couldn't draw this: ${error.message}.`));
                say('');
            }
        }
        if (names.length > 1) {
            for (const name of names) {
                const tab = toggle(make[name][0], `Show the ${{ board: 'board', solid: 'board in 3D (Alt+3)', schematic: 'schematic' }[name]}`, () => open(name));
                tabs.set(name, tab);
                switcher.append(tab.node);
            }
        }
        if (make.solid) openSolid = () => open(current === 'solid' ? 'board' : 'solid');
        tools.prepend(switcher);
        await open(view in make ? view : names[0]);
        if (!bom || !hasBoard || gone) return;
        table.hidden = false;
        list = bomTable(table, design, (parts) => { open('board').then(() => panes.get('board')?.light(parts)); });
        bomEdge(frame, stage, table);
        onSummary([list.summary, bom.about.revision && `revision ${bom.about.revision}`, bom.about.date].filter(Boolean).join(' · '));
    }

    Promise.resolve(load((text) => { if (!gone) say(text); }))
        .then((files) => { if (!gone) say(files.length > 1 ? `Reading ${plural(files.length, 'file')}…` : 'Reading the design…'); return gone ? null : work.ask(what, files); })
        .then((design) => { if (design && !gone) return show(design); return null; })
        .catch((error) => {
            if (gone) return;
            say(`Couldn't preview this file: ${error.message}.`);
            onSummary('Preview failed');
        });
    return handle;
}
