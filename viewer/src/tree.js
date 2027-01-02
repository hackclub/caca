import { button, el } from './dom.js';
import { keepUnselected, slide } from './fold.js';
import { moveEye } from './icon-motion.js';

// The arrow that opens and closes `item`, a .cad-node, over its .cad-children.
export function caretOf(item, label, icon, open = true) {
    const caret = button('cad-caret', icon, open ? `Collapse ${label}` : `Expand ${label}`);
    keepUnselected(caret);
    caret.addEventListener('click', (event) => {
        const isOpen = item.classList.toggle('is-open');
        caret.title = `${isOpen ? 'Collapse' : 'Expand'} ${label}`;
        caret.setAttribute('aria-label', caret.title);
        // (Opened to show a row in it, that is there at once.)
        if (event.isTrusted) slide(item, caret.parentElement, isOpen);
    });
    item.classList.toggle('is-open', open);
    return caret;
}

// Opens what a row is in.
export function unfold(row) {
    for (let node = row.closest('.cad-node').parentElement.closest('.cad-node'); node; node = node.parentElement.closest('.cad-node')) {
        if (!node.classList.contains('is-open')) node.querySelector('.cad-caret').click();
    }
}

// The rows of the parts list, drawn with a set of icons. `switched(row, object,
// was, onChange)` is told when a row's own switch was pressed: how it was before, and
// an `object` whose `visible` also keeps the row right.
export function treeEntries(icons, { switched = () => {} } = {}) {
    // One entry: a caret when it has children, a switch when it can
    // be shown and hidden, its icon and its name. Returns the entry and the list
    // its children go in.
    function entry({ label, icon, object = null, onChange = null, onSelect = null, selectTitle = null, open = true, off = false, offTitle = '', note = null }) {
        const item = el('li', 'cad-node');
        const row = el('div', 'cad-row');
        const children = el('ul', 'cad-children');
        row.append(caretOf(item, label, icons.tree.caret, open));

        // Puts the bulb right after something else showed or hid the object.
        let sync = () => {};
        if (object) {
            const bulb = button('cad-bulb', icons.tree.bulb, '');
            sync = () => {
                bulb.setAttribute('aria-pressed', String(object.visible));
                bulb.title = `${object.visible ? 'Hide' : 'Show'} ${label}`;
                bulb.setAttribute('aria-label', bulb.title);
                item.classList.toggle('is-off', !object.visible);
            };
            bulb.addEventListener('click', () => {
                const was = object.visible;
                object.visible = !was;
                moveEye(bulb, sync);
                switched(row, { get visible() { return object.visible; }, set visible(on) { object.visible = on; sync(); } }, was, onChange);
                onChange();
            });
            sync();
            row.append(bulb);
        } else if (off) {
            // A body the file has no preview of (see `hiddenNote` in programs.js). Say so
            // instead of offering a dead bulb.
            item.classList.add('is-off', 'is-unavailable');
            row.title = offTitle;
            row.append(el('span', 'cad-bulb-gap'));
            note = 'hidden in file';
        } else {
            row.append(el('span', 'cad-bulb-gap'));
        }
        const glyph = el('span', 'cad-icon');
        glyph.innerHTML = icon;
        const name = el('span', 'cad-name', label);
        if (onSelect) {
            name.classList.add('is-selectable');
            name.title = selectTitle || `Select ${label} to move it`;
            name.addEventListener('click', onSelect);
        }
        row.append(glyph, name);
        if (note !== null) row.append(el('span', 'cad-count', note));
        item.append(row, children);
        return { item, row, children, sync };
    }

    function setLeaf(node) {
        node.item.classList.add('is-leaf');
        return node;
    }

    // Shows a row that may be folded away or scrolled out of sight: opens what it
    // is in, and scrolls the list, never the page, to put it in the middle.
    function reveal(row) {
        unfold(row);
        const pane = row.closest('.cad-browser');
        // Folded up itself, it is left so.
        if (!pane?.querySelector('details').open) return;
        // The title and the line about several selected cover its ends.
        const { top, bottom } = pane.getBoundingClientRect();
        const from = top + pane.querySelector('.cad-pane-title').offsetHeight;
        const to = bottom - (pane.querySelector('.cad-chosen:not([hidden])')?.offsetHeight || 0);
        const place = row.getBoundingClientRect();
        if (place.top >= from && place.bottom <= to) return;
        pane.scrollTo({
            top: pane.scrollTop + (place.top + place.bottom) / 2 - (from + to) / 2,
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        });
    }

    return { entry, setLeaf, reveal };
}
