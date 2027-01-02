// Callouts, as GitHub and Obsidian write them: a quote that starts [!NOTE], with
// a title of its own if one follows, and folded away if a - does (or open, but
// foldable, if a + does).

import { foldable } from '@arcaege/caca';

// The five looks, and the other names Obsidian has for each.
const LOOKS = {
    note: ['info', 'todo', 'abstract', 'summary', 'tldr', 'example', 'quote', 'cite'],
    tip: ['hint', 'success', 'check', 'done'],
    important: [],
    warning: ['attention', 'question', 'help', 'faq'],
    caution: ['danger', 'error', 'bug', 'failure', 'fail', 'missing'],
};
const lookOf = (name) => Object.keys(LOOKS).find((look) => look === name || LOOKS[look].includes(name)) || 'note';

const icon = (body) => `<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
    note: icon('<circle cx="8" cy="8" r="6.2"/><path d="M8 7.4v3.6M8 4.9v.1"/>'),
    tip: icon('<path d="M5.8 11.2C5.8 9.6 3.8 8.8 3.8 6a4.2 4.2 0 0 1 8.4 0c0 2.8-2 3.6-2 5.2zM6.4 14h3.2"/>'),
    important: icon('<path d="M2 2.5h12v8.5H8.5L5.5 14v-3H2zM8 4.8v2.4M8 9v.1"/>'),
    warning: icon('<path d="M8 2 14.5 13.5h-13zM8 6.5v3.2M8 11.5v.1"/>'),
    caution: icon('<path d="M5.4 1.8h5.2l3.6 3.6v5.2l-3.6 3.6H5.4l-3.6-3.6V5.4zM8 4.8v3.8M8 11v.1"/>'),
};

export function callouts(page) {
    for (const quote of page.querySelectorAll('blockquote')) {
        const first = quote.firstElementChild;
        const start = first?.firstChild;
        const said = first?.nodeName === 'P' && start?.nodeType === Node.TEXT_NODE && start.data.match(/^\s*\[!([\w-]+)\]([+-]?)[ \t]*/);
        if (!said) continue;
        const name = said[1].toLowerCase();
        start.data = start.data.slice(said[0].length);

        // The rest of that line is the title.
        const title = document.createElement('span');
        while (first.firstChild) {
            const node = first.firstChild;
            if (node.nodeName === 'BR') { node.remove(); break; }
            const end = node.nodeType === Node.TEXT_NODE ? node.data.indexOf('\n') : -1;
            if (end >= 0) {
                title.append(node.data.slice(0, end));
                node.data = node.data.slice(end + 1);
                break;
            }
            title.append(node);
        }
        if (!first.textContent.trim() && !first.querySelector('img')) first.remove();
        if (!title.textContent.trim()) title.textContent = name[0].toUpperCase() + name.slice(1).replaceAll('-', ' ');

        const box = document.createElement(said[2] ? 'details' : 'div');
        if (said[2] === '+') box.open = true;
        box.className = `callout is-${lookOf(name)}`;
        const head = document.createElement(said[2] ? 'summary' : 'p');
        head.className = 'callout-title';
        head.innerHTML = ICONS[lookOf(name)];
        head.append(title);
        box.append(head, ...quote.childNodes);
        quote.replaceWith(box);
        if (said[2]) foldable(box);
    }
}
