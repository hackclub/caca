import { el } from './dom.js';
import { iconOf, keyGroups, notesOf, sharedFolder } from './key-files.js';
import { onshapeLinks } from './onshape.js';

// What goes around the tree in the list of files: a search box, and tabs for
// the key files (key-files.js says which) and all of them. Onshape designs that
// the Markdown files link to are listed with the 3D files. One view is in the
// page at a time.

// As few as this are all in sight anyway, so they start as the tree.
const FEW = 10;
const FOUND = 300;
const MORE = 200;
const NOTE_LIMIT = 1024 * 1024;
// Markdown files read at once. (A page can be downloading them.)
const READERS = 2;


// `tree` is the list of all files. `show(entry)` opens one, and `can(entry)`
// says whether there is anything to open. `notes` is how many Markdown files to
// look through for links. `isArchive(entry)` says which are zips still to be
// opened, whose files aren't known. Returns { select(entry), update(entries, added),
// tree(), search(), destroy() }.
export function filesSidebar(pane, tree, { entries, suggested, icons, show, can, isArchive, sizeText, notes }) {
    // Paths go without the folder that everything is in.
    let base = 0;
    const pathOf = (entry) => entry.path.slice(base);
    const folderOf = (entry) => pathOf(entry).slice(0, Math.max(0, pathOf(entry).lastIndexOf('/')));
    let groups = [];
    // The files each key row is for, to find one that was opened elsewhere.
    const keys = new Map();
    // How many of each group's rows show.
    const open = new Map();
    let paths = [];
    function sort() {
        base = sharedFolder(entries).length;
        groups = keyGroups(entries, suggested);
        keys.clear();
        for (const group of groups) for (const row of group.rows) for (const entry of row.entries ?? [row.entry]) keys.set(entry, { group, row });
        open.clear();
        for (const group of groups) open.set(group, group.rows.filter(({ hidden }) => !hidden).length);
        paths = entries.map((entry) => pathOf(entry).toLowerCase());
    }
    sort();
    let view = groups.length && entries.length > FEW ? 'key' : 'all';
    let query = '';
    let current = null;
    let gone = false;
    // The rows in view, but for the tree's own, by the files they are for.
    let marks = new Map();

    // ---- rows ----

    function named(name, sub) {
        const box = el('span', 'cad-files-label');
        const line = el('span', 'cad-files-name');
        // The ending stays in sight where a name is cut short.
        const cut = name.lastIndexOf('.');
        const stem = cut > 0 && name.length - cut < 14 ? name.slice(0, cut) : name;
        line.append(el('span', 'cad-files-stem', stem), el('span', 'cad-files-ending', name.slice(stem.length)));
        box.append(line);
        if (sub) box.append(el('span', 'cad-files-sub', sub));
        return box;
    }
    function fileRow({ entry, folder, entries: together }, sub = '') {
        const opens = !entry.encrypted && can(entry);
        const row = el(opens ? 'button' : 'div', 'cad-files-row cad-files-key');
        row.innerHTML = icons.files[iconOf(entry.name)];
        const count = together && `${folder} · ${together.length} files`;
        row.append(count ? el('span', 'cad-files-label cad-files-name', count) : named(entry.name, sub));
        row.title = count || pathOf(entry);
        if (opens) {
            row.type = 'button';
            row.addEventListener('click', () => show(entry));
        } else if (entry.encrypted) {
            row.append(el('span', 'cad-files-tag is-muted', 'encrypted'));
        }
        const all = together ?? [entry];
        if (all.every(({ size }) => size !== null)) row.append(el('span', 'cad-files-size', sizeText(all.reduce((sum, { size }) => sum + size, 0))));
        for (const one of all) marks.set(one, row);
        mark(row, all.includes(current));
        const item = el('li', 'cad-files-node');
        item.append(row);
        return item;
    }
    function mark(row, on) {
        row.classList.toggle('is-selected', on);
        if (on) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
    }
    function linkRow({ url, label, from }) {
        const row = el('a', 'cad-files-row cad-files-key cad-files-link');
        Object.assign(row, { href: url, target: '_blank', rel: 'noopener noreferrer', title: `${url}\nFrom ${from}` });
        row.innerHTML = icons.files.model;
        const box = el('span', 'cad-files-label');
        box.append(el('span', 'cad-files-name', label || 'Onshape document'), el('span', 'cad-files-sub', 'Onshape · opens in a new tab'));
        row.append(box);
        row.insertAdjacentHTML('beforeend', icons.files.outside);
        const item = el('li', 'cad-files-node');
        item.append(row);
        return item;
    }

    // ---- the key files ----

    const links = new Map();
    // The links in each view, filled in as they are found.
    const linkLists = { key: el('ul', 'cad-files-list'), all: el('ul', 'cad-files-list') };
    const section = (title, ...lists) => {
        const box = el('section', 'cad-files-group');
        box.append(el('h3', 'cad-files-title', title), ...lists);
        return box;
    };
    const fills = new Map();
    const keyView = el('div', 'cad-files-view');
    const nothing = el('p', 'cad-files-status', 'No key files here. All files has the rest.');
    function drawKeys() {
        fills.clear();
        const sections = groups.map((group) => {
            const list = el('ul', 'cad-files-list');
            const more = el('button', 'cad-files-more');
            more.type = 'button';
            const least = open.get(group);
            const fill = () => {
                const rows = group.rows.slice(0, open.get(group));
                const names = new Map();
                for (const { entry } of rows) names.set(entry.name, (names.get(entry.name) ?? 0) + 1);
                // Two of one name are told apart by their folders.
                list.replaceChildren(...rows.map((row) => fileRow(row, names.get(row.entry.name) > 1 ? folderOf(row.entry) : '')));
                const left = group.rows.length - rows.length;
                more.hidden = group.rows.length <= least;
                more.textContent = left ? `Show ${Math.min(left, MORE)} more` : 'Show fewer';
                more.setAttribute('aria-label', `${more.textContent}, ${group.title}`);
                more.setAttribute('aria-expanded', String(rows.length > least));
            };
            more.addEventListener('click', () => {
                const shown = open.get(group);
                open.set(group, shown < group.rows.length ? Math.min(shown + MORE, group.rows.length) : least);
                fill();
            });
            fills.set(group, fill);
            return { id: group.id, box: section(group.title, list, ...(group.id === '3d' ? [linkLists.key] : []), more) };
        });
        if (!sections.some(({ id }) => id === '3d')) {
            const after = sections.findLastIndex(({ id }) => id === 'readme' || id === 'journal');
            sections.splice(after + 1, 0, { id: 'links', box: section('3D', linkLists.key) });
        }
        keyView.replaceChildren(nothing, ...sections.map(({ box }) => box));
    }

    // ---- all files ----

    const allView = el('div', 'cad-files-view');
    const allLinks = section('Linked designs', linkLists.all);
    allView.append(tree, allLinks);

    function drawLinks() {
        for (const list of Object.values(linkLists)) list.replaceChildren(...[...links.values()].map(linkRow));
        allLinks.hidden = !links.size;
        if (!groups.some(({ id }) => id === '3d')) linkLists.key.parentNode.hidden = !links.size;
        nothing.hidden = Boolean(groups.length || links.size);
    }

    // ---- searching ----

    const foundView = el('div', 'cad-files-view');
    function drawFound() {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const found = [];
        entries.forEach((entry, k) => { if (words.every((word) => paths[k].includes(word))) found.push(entry); });
        // Those named so come before those in a folder named so.
        const inName = (entry) => words.every((word) => entry.name.toLowerCase().includes(word));
        const sorted = [...found.filter(inName), ...found.filter((entry) => !inName(entry))].slice(0, FOUND);
        const list = el('ul', 'cad-files-list');
        list.setAttribute('aria-label', 'Files found');
        list.append(...sorted.map((entry) => fileRow({ entry }, folderOf(entry))));
        foundView.replaceChildren(list);
        said.textContent = found.length > FOUND ? `The first ${FOUND} of ${found.length.toLocaleString()} files. Type more to narrow it down.`
            : found.length ? `${found.length} file${found.length === 1 ? '' : 's'}` : 'No files match.';
        const closed = entries.filter(isArchive).length;
        if (closed) said.textContent = `${said.textContent.replace(/\.$/, '')}. Not looked in: ${closed} zip${closed === 1 ? " that isn't" : "s that aren't"} open.`;
    }

    // ---- the box and the tabs ----

    const head = el('div', 'cad-files-head');
    const field = el('label', 'cad-files-search');
    field.innerHTML = icons.files.search;
    const input = el('input');
    Object.assign(input, { type: 'search', autocomplete: 'off', spellcheck: false, title: 'Search the files (/)' });
    input.setAttribute('aria-keyshortcuts', '/');
    function count() {
        const all = `Search ${entries.length.toLocaleString()} files`;
        input.placeholder = all;
        input.setAttribute('aria-label', all);
    }
    count();
    field.append(input);
    const tabs = el('div', 'cad-files-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Which files to list');
    const said = el('p', 'cad-files-status');
    said.setAttribute('role', 'status');
    const body = el('div', 'cad-files-body');
    const buttons = Object.fromEntries([['key', 'Key files'], ['all', 'All files']].map(([name, words]) => {
        const tab = el('button', 'cad-files-tab', words);
        tab.type = 'button';
        tab.setAttribute('role', 'tab');
        tab.addEventListener('click', () => { view = name; draw(); pane.scrollTop = 0; });
        return [name, tab];
    }));
    tabs.append(buttons.key, buttons.all);
    tabs.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        view = view === 'key' ? 'all' : 'key';
        draw();
        buttons[view].focus();
    });
    head.append(field, tabs);
    pane.classList.add('has-search');
    pane.prepend(head, said);
    pane.append(body);

    function draw() {
        const searching = Boolean(query.trim());
        marks = new Map();
        tabs.hidden = searching;
        said.hidden = !searching;
        for (const [name, tab] of Object.entries(buttons)) {
            tab.setAttribute('aria-selected', String(name === view));
            tab.tabIndex = name === view ? 0 : -1;
        }
        if (searching) drawFound();
        else if (view === 'key') for (const fill of fills.values()) fill();
        const next = searching ? foundView : view === 'key' ? keyView : allView;
        // (Putting the same one in again would take the focus off its rows.)
        if (body.firstChild !== next) body.replaceChildren(next);
    }
    input.addEventListener('input', () => { query = input.value; draw(); pane.scrollTop = 0; });
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') body.querySelector('button.cad-files-key')?.click();
        else if (event.key === 'Escape' && input.value) {
            event.preventDefault();
            input.value = '';
            query = '';
            draw();
        }
    });
    // Up and down go from row to row, and from the box to the first.
    pane.addEventListener('keydown', (event) => {
        const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (!by) return;
        const rows = [...body.querySelectorAll(':is(button, a, summary).cad-files-row')].filter((row) => row.getClientRects().length);
        const at = rows.indexOf(document.activeElement);
        if (at < 0 && (document.activeElement !== input || by < 0)) return;
        event.preventDefault();
        (at + by < 0 ? input : rows[Math.min(at + by, rows.length - 1)])?.focus();
    });

    // ---- Onshape links ----

    // The Markdown files looked through, and the links in each.
    const looked = [];
    const found = new Map();
    async function look(some) {
        const waiting = notesOf(some).filter(({ size, encrypted }) => !encrypted && (size ?? 0) <= NOTE_LIMIT).slice(0, notes);
        looked.push(...waiting);
        let next = 0;
        await Promise.all(Array.from({ length: READERS }, async () => {
            while (next < waiting.length && !gone) {
                const entry = waiting[next++];
                const text = await entry.bytes().then((bytes) => new TextDecoder().decode(bytes.subarray(0, NOTE_LIMIT)), () => '');
                const linked = onshapeLinks(text);
                if (!linked.length || gone) continue;
                found.set(entry, linked);
                // In the files' order, whichever was read first.
                links.clear();
                for (const note of looked) {
                    for (const link of found.get(note) ?? []) {
                        if (!links.get(link.key)?.label) links.set(link.key, link.label || !links.has(link.key) ? { ...link, from: pathOf(note) } : links.get(link.key));
                    }
                }
                drawLinks();
            }
        }));
    }

    drawKeys();
    drawLinks();
    draw();
    look(entries);

    return {
        // More files have come: all there are now, and those that are new.
        update(all, added) {
            entries = all;
            sort();
            count();
            drawKeys();
            drawLinks();
            draw();
            look(added);
        },
        // Goes to the list of all files.
        tree() {
            input.value = '';
            query = '';
            view = 'all';
            draw();
        },
        // Goes to the search box, with what is in it selected to be typed over.
        search() {
            input.focus();
            input.select();
        },
        // Marks the file being shown, and brings it into the view.
        select(entry) {
            for (const row of new Set(marks.values())) mark(row, false);
            current = entry;
            const key = keys.get(entry);
            if (key) {
                const { group, row } = key;
                open.set(group, Math.max(open.get(group), group.rows.indexOf(row) + 1));
            } else {
                view = 'all';
            }
            if (query.trim()) {
                if (marks.has(entry)) mark(marks.get(entry), true);
            } else if (view === 'all' || !marks.has(entry)) {
                draw();
            } else {
                mark(marks.get(entry), true);
            }
        },
        // The row of the file being shown, unless it is the tree's.
        get row() { return marks.get(current) ?? null; },
        destroy() { gone = true; },
    };
}
