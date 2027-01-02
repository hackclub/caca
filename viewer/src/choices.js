import { button, el } from './dom.js';

// Choosing several bodies and components in the browser, to show or hide them
// together. Shift takes everything in view between the last one clicked and
// this one, and Ctrl (or Cmd) adds one or takes it out. A plain click still
// selects just the one, which `selected()` gives and `select(object)` sets.
//
// `rows` has each object's row and `showing` what a row shows and hides: its
// { get on, get there, show(on) }, `there` being whether it can be seen.
// `marked()` is told when others are chosen, and `changed()` once when several have changed, and `switched(all, on)` which
// were shown or hidden, each as what it shows with how it `was` before. `taken(objects)` is given
// what was chosen first, and whether it takes that for something else.
// `formats`, where there are any, are the [id, name, title] of the kinds of file
// they can be saved as, by `save(id)`.
export function choices({ tree, pane, rows, showing, selected, select, changed, marked = () => {}, switched = () => {}, taken = () => false, formats = [], save, escapes, signal }) {
    const chosen = new Set();
    // The row that a range starts at.
    let from = null;
    const objectOf = (row) => { for (const [object, one] of rows) if (one === row) return object; return null; };

    const bar = el('div', 'cad-chosen');
    bar.hidden = true;
    const count = el('span', 'cad-chosen-count');
    count.setAttribute('role', 'status');
    const act = (label, title, on) => {
        const one = button('cad-chosen-button', '', title);
        one.textContent = label;
        one.addEventListener('click', () => showAll(on));
        return one;
    };
    bar.append(count, act('Show', 'Show the selected (V)', true), act('Hide', 'Hide the selected (V)', false));
    if (formats.length) {
        // A second line with the kinds of file.
        const kinds = el('span', 'cad-chosen-kinds', 'Export as');
        kinds.id = `cad-kinds-${Math.random().toString(36).slice(2)}`;
        kinds.hidden = true;
        const opener = button('cad-chosen-button', '', 'Save the selected as a file');
        opener.textContent = 'Export';
        opener.setAttribute('aria-expanded', 'false');
        opener.setAttribute('aria-controls', kinds.id);
        opener.addEventListener('click', () => {
            kinds.hidden = !kinds.hidden;
            opener.setAttribute('aria-expanded', String(!kinds.hidden));
        });
        for (const [id, label, title] of formats) {
            const one = button('cad-chosen-button', '', title);
            one.textContent = label;
            one.addEventListener('click', () => save(id));
            kinds.append(one);
        }
        bar.append(opener, kinds);
    }
    pane.append(bar);

    function mark(next) {
        for (const row of chosen) if (!next.includes(row)) row.classList.remove('is-selected');
        chosen.clear();
        for (const row of next) { chosen.add(row); row.classList.add('is-selected'); }
        bar.hidden = !chosen.size;
        count.textContent = `${chosen.size} selected`;
        marked();
    }

    // Several, or one that can't be seen, are chosen here; one that is shown is
    // selected as a click on it would.
    function choose(next) {
        if (taken(next.map(objectOf))) return;
        const only = next.length === 1 && showing.get(next[0]).there ? objectOf(next[0]) : null;
        select(only);
        mark(only ? [] : next);
    }

    const current = () => (chosen.size ? [...chosen] : [rows.get(selected())].filter(Boolean));

    function showAll(on, all = current()) {
        if (!all.length) return;
        // One that is hidden is no longer selected, so it is kept here for
        // showing it again.
        const before = all.map((row) => ({ shows: showing.get(row), was: showing.get(row).on }));
        for (const { shows } of before) shows.show(on);
        switched(before, on);
        changed();
        mark(all);
    }

    tree.addEventListener('click', (event) => {
        const row = event.target.closest('.cad-row');
        if (!showing.has(row)) return;
        const pressed = event.target.closest('button');
        if (pressed) {
            // The switch of one of several is the switch of them all, and what
            // is selected stays so when it is hidden.
            if (!pressed.classList.contains('cad-bulb') || !current().includes(row)) return;
            event.stopPropagation();
            showAll(!showing.get(row).on);
            return;
        }
        if (event.shiftKey) {
            const start = from?.isConnected && from.offsetParent ? from : current()[0] || row;
            const inView = [...tree.querySelectorAll('.cad-row')].filter((one) => showing.has(one) && one.offsetParent);
            const [a, b] = [inView.indexOf(start), inView.indexOf(row)].sort((x, y) => x - y);
            const range = inView.slice(Math.max(a, 0), b + 1);
            from = start;
            choose(event.ctrlKey || event.metaKey ? [...new Set([...current(), ...range])] : range);
        } else if (event.ctrlKey || event.metaKey) {
            const now = current();
            from = row;
            choose(now.includes(row) ? now.filter((one) => one !== row) : [...now, row]);
        } else {
            from = row;
            // One that can't be seen can't be picked up in the view, but can
            // still be shown or exported.
            if (showing.get(row).there) return;
            choose([row]);
        }
        event.preventDefault();
        event.stopPropagation();
    }, { capture: true, signal });
    // Shift would select the text between, too.
    tree.addEventListener('mousedown', (event) => {
        if (event.shiftKey && showing.has(event.target.closest('.cad-row'))) event.preventDefault();
    }, { signal });

    escapes.push(() => {
        if (!chosen.size) return false;
        mark([]);
        return true;
    });

    return {
        // The objects of what is selected.
        objects: () => current().map(objectOf),
        // Those of them that were chosen here.
        several: () => [...chosen].map(objectOf),
        // Selects these rows, as clicks on them would.
        take(rows) { choose(rows.filter((row) => showing.has(row))); },
        // Something else was selected.
        clear: () => { if (chosen.size) mark([]); },
        // Hides what is selected, or shows it if none of it is shown; or
        // those rows instead. Whether there was anything.
        toggle(all = current()) {
            if (all.length) showAll(!all.some((row) => showing.get(row).on), all);
            return all.length > 0;
        },
    };
}
