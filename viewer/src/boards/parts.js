import { button, el } from '../dom.js';

// What the panes of a board's viewer are built with, in the viewer's own markup.

const byNumber = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
export const inOrder = (a, b) => byNumber(a, b);
export const plural = (count, one, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
/** A length, to a hundredth of a millimetre or a thousandth where asked. */
export const mm = (value, digits = 2) => `${Number(value.toFixed(digits))} mm`;

// Tabs over a list: `tabs` are [name, fill(body)], and each is filled when it is
// first opened.
export function tabbed(tabs) {
    const box = el('div', 'cad-board-tabbed');
    const row = el('div', 'cad-board-tabs');
    row.setAttribute('role', 'tablist');
    box.append(row);
    const open = tabs.map(([name, fill]) => {
        const tab = el('button', 'cad-board-tab', name);
        tab.type = 'button';
        tab.setAttribute('role', 'tab');
        const body = el('div', 'cad-board-tab-body');
        body.setAttribute('role', 'tabpanel');
        body.setAttribute('aria-label', name);
        body.hidden = true;
        row.append(tab);
        box.append(body);
        const show = () => {
            for (const other of row.children) other.setAttribute('aria-selected', String(other === tab));
            for (const other of box.querySelectorAll(':scope > .cad-board-tab-body')) other.hidden = other !== body;
            if (!body.firstChild) fill(body);
        };
        tab.addEventListener('click', show);
        return show;
    });
    row.hidden = tabs.length < 2;
    open[0]?.();
    return box;
}

// More rows than this, and the rest wait for a search to narrow them down.
const MOST = 500;

// A list to look through: `rows` are { id, name, note }, and `pick(row)` is told
// which was clicked. Gives { box, mark(id) }, which marks a row as selected.
export function searchList({ rows, what, pick }) {
    const box = el('div', 'cad-board-list');
    const search = el('input', 'cad-board-search');
    search.type = 'search';
    search.placeholder = `Filter ${what}`;
    search.setAttribute('aria-label', search.placeholder);
    const list = el('ul', 'cad-tree');
    const more = el('p', 'cad-note');
    let marked = null;
    const draw = () => {
        const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
        const found = rows.filter((row) => words.every((word) => `${row.name} ${row.note ?? ''}`.toLowerCase().includes(word)));
        list.replaceChildren(...found.slice(0, MOST).map((row) => {
            const item = el('li');
            const line = el('button', 'cad-row cad-board-row');
            line.type = 'button';
            line.dataset.id = row.id;
            line.append(el('span', 'cad-name', row.name), el('span', 'cad-count', row.note ?? ''));
            line.title = [row.name, row.note].filter(Boolean).join(' · ');
            line.addEventListener('click', () => pick(row));
            item.append(line);
            return item;
        }));
        more.textContent = !found.length ? `No ${what} match.` : found.length > MOST ? `${found.length - MOST} more. Filter to narrow them down.` : '';
        more.hidden = !more.textContent;
        mark(marked);
    };
    const mark = (id) => {
        marked = id;
        for (const line of list.querySelectorAll('.cad-row')) {
            const is = line.dataset.id === String(id);
            line.classList.toggle('is-selected', is);
            line.setAttribute('aria-pressed', String(is));
        }
    };
    search.addEventListener('input', draw);
    if (rows.length > 8) box.append(search);
    box.append(list, more);
    draw();
    return { box, mark };
}

// A link only for a web address: what a file gives is otherwise words.
function valueOf(text) {
    if (!/^https?:\/\/\S+$/i.test(text)) return el('span', '', text);
    const link = el('a', '', text);
    link.href = text;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
}

// Fills a panel with what is selected: `facts` are [name, value], and `lists` are
// { title, rows: [{ name, note, pick }] }.
export function describe(panel, { title, detail, facts = [], lists = [], note }, close) {
    const head = el('div', 'cad-dialog-head');
    const heading = el('div', 'cad-dialog-title');
    heading.append(el('span', '', title));
    if (detail) heading.append(el('span', 'cad-dialog-name', detail));
    const shut = button('cad-dialog-close', '×', 'Close');
    shut.addEventListener('click', close);
    head.append(heading, shut);
    const body = el('div', 'cad-dialog-body');
    const given = facts.filter(([, value]) => value);
    if (given.length) {
        const all = el('dl', 'cad-params cad-board-facts');
        for (const [name, value] of given) {
            const row = el('div', 'cad-param');
            const holder = el('dd');
            holder.append(valueOf(String(value)));
            row.append(el('dt', '', name), holder);
            all.append(row);
        }
        body.append(all);
    }
    for (const { title: name, rows } of lists) {
        if (!rows.length) continue;
        body.append(el('p', 'cad-board-heading', name));
        const list = el('ul', 'cad-tree');
        for (const row of rows.slice(0, MOST)) {
            const item = el('li');
            const line = el(row.pick ? 'button' : 'div', 'cad-row cad-board-row');
            if (row.pick) {
                line.type = 'button';
                line.addEventListener('click', row.pick);
            }
            line.append(el('span', 'cad-name', row.name), el('span', 'cad-count', row.note ?? ''));
            item.append(line);
            list.append(item);
        }
        body.append(list);
        if (rows.length > MOST) body.append(el('p', 'cad-dialog-note', `and ${rows.length - MOST} more`));
    }
    if (note) body.append(el('p', 'cad-dialog-note', note));
    panel.replaceChildren(head, body);
    panel.hidden = false;
}

// A toolbar button that stays down.
export function toggle(words, title, does) {
    const node = el('button', 'cad-tool', words);
    node.type = 'button';
    node.title = title;
    node.setAttribute('aria-pressed', 'false');
    const set = (on) => node.setAttribute('aria-pressed', String(on));
    node.addEventListener('click', () => does(node.getAttribute('aria-pressed') !== 'true'));
    return { node, set };
}

// Two points clicked on a design, and how far apart they are.
export function ruler(panel, changed) {
    let on = false;
    let points = [];
    const show = () => {
        const [a, b] = points;
        describe(panel, {
            title: 'MEASURE',
            facts: b ? [['Distance', mm(Math.hypot(b.x - a.x, b.y - a.y), 3)], ['Across', mm(Math.abs(b.x - a.x), 3)], ['Up', mm(Math.abs(b.y - a.y), 3)]] : [],
            note: !a ? 'Click where to measure from.' : !b ? 'Click where to measure to.' : null,
        }, () => tool.turn(false));
    };
    const tool = {
        get on() { return on; },
        get points() { return points; },
        turn(to) {
            on = to;
            points = [];
            if (on) show(); else panel.hidden = true;
            changed();
        },
        click(point) {
            points = points.length === 1 ? [points[0], point] : [point];
            show();
            changed();
        },
    };
    return tool;
}
