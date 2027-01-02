// The list of keyboard shortcuts, which ? opens over the view. It says what
// `groups()` has just then, in the form that keys.js gives the keys themselves, so
// it can't name a key that does nothing.

import { button, el } from './dom.js';
import { growing } from './grow.js';
import { isAsking, isTyping } from './keys.js';

const isMac = () => /mac|iphone|ipad/i.test(globalThis.navigator?.userAgentData?.platform || globalThis.navigator?.platform || '');
const ON_A_MAC = { Ctrl: 'Cmd', Alt: 'Option', Backspace: 'Delete' };
const ARROWS = ['Up', 'Down', 'Left', 'Right'];
// What is drawn for a key, and what a screen reader says for a sign it might skip.
const DRAWN = { Up: '↑', Down: '↓', Left: '←', Right: '→' };
const ALOUD = { Up: 'Up arrow', Down: 'Down arrow', Left: 'Left arrow', Right: 'Right arrow', '+': 'Plus', '-': 'Minus', '`': 'Backtick', '~': 'Tilde', '?': 'Question mark', '/': 'Slash' };

/**
 * The lines for a group's keys: { words, presses }, where each press is the keys that
 * go together. Those that do the same share a line, and four arrows are one.
 */
export function linesOf(keys, mac = isMac()) {
    const lines = new Map();
    for (const [name, given] of Object.entries(keys)) {
        if (!given) continue;
        const [words] = given;
        if (!lines.has(words)) lines.set(words, []);
        // (Not at the end, where a + is the key itself.)
        lines.get(words).push(name.split(/\+(?=.)/));
    }
    return [...lines].map(([words, presses]) => {
        const isArrow = (press) => ARROWS.includes(press.at(-1));
        const all = presses.length === ARROWS.length && presses.every(isArrow) ? [[...presses[0].slice(0, -1), 'Arrow keys']] : presses;
        return { words, presses: all.map((press) => press.map((key) => (mac && ON_A_MAC[key]) || key)) };
    });
}

function keycaps(presses) {
    return presses.flatMap((press, k) => {
        const together = el('span', 'cad-shortcut');
        press.forEach((key, i) => {
            if (i) together.append('+');
            const cap = el('kbd', '', DRAWN[key] ?? key);
            together.append(cap);
            if (!ALOUD[key]) return;
            cap.setAttribute('aria-hidden', 'true');
            together.append(el('span', 'cad-aloud', ALOUD[key]));
        });
        return k ? [' or ', together] : [together];
    });
}

/**
 * Puts the list in `stage`, closed. Gives `on`, whether it is open; toggle(); close(),
 * which says whether it was; and again(), for when `groups()` has others. `own` is a
 * button of the page's to open it with, which shows for as long as there is a list.
 * Without it there is one in `tools`, if that is given. `signal` ends it all.
 */
export function shortcuts({ stage, tools, icon, own = null, groups, signal }) {
    const panel = el('div', 'cad-dialog cad-shortcuts');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Keyboard shortcuts');
    panel.hidden = true;
    const head = el('div', 'cad-dialog-head');
    const shut = button('cad-dialog-close', '×', 'Close (Esc)');
    shut.setAttribute('aria-label', 'Close');
    shut.addEventListener('click', () => close());
    head.append(el('div', 'cad-dialog-title', 'KEYBOARD SHORTCUTS'), shut);
    const body = el('div', 'cad-dialog-body');
    body.tabIndex = -1;
    const all = el('div', 'cad-shortcuts-groups');
    body.append(all);
    panel.append(head, body);
    stage.append(panel);
    growing(panel, { signal });

    const opener = own ?? button('cad-tool cad-shortcuts-open', '', 'Keyboard shortcuts (?)');
    if (own) {
        own.hidden = false;
        signal.addEventListener('abort', () => { own.hidden = true; own.setAttribute('aria-expanded', 'false'); });
    } else {
        opener.append(Object.assign(el('span', 'cad-icon'), { innerHTML: icon }));
        opener.setAttribute('aria-label', 'Keyboard shortcuts');
        tools?.append(opener);
    }
    opener.setAttribute('aria-keyshortcuts', '?');
    opener.setAttribute('aria-haspopup', 'dialog');
    opener.setAttribute('aria-expanded', 'false');
    opener.addEventListener('click', () => toggle(), { signal });

    // What had the keyboard before, to give it back.
    let before = null;
    const isOn = () => !panel.hidden;
    // (Of the element the viewer is in the shadow of, where it is in one.)
    const focused = () => panel.getRootNode().activeElement;
    function fill() {
        all.replaceChildren(...groups().map(({ title, keys }) => [title, linesOf(keys)]).filter(([, lines]) => lines.length).map(([title, lines]) => {
            const group = el('div', 'cad-shortcuts-group');
            const heading = el('p', 'cad-board-heading', title);
            heading.setAttribute('role', 'heading');
            heading.setAttribute('aria-level', '3');
            const list = el('dl', 'cad-params');
            for (const { words, presses } of lines) {
                const line = el('div', 'cad-param');
                const given = el('dd');
                given.append(...keycaps(presses));
                line.append(el('dt', '', words), given);
                list.append(line);
            }
            group.append(heading, list);
            return group;
        }));
    }
    function open() {
        fill();
        before = focused();
        panel.hidden = false;
        opener.setAttribute('aria-expanded', 'true');
        body.scrollTop = 0;
        // (So that it is read out, and the arrows scroll it.)
        body.focus({ preventScroll: true });
    }
    function close() {
        if (!isOn()) return false;
        const had = panel.contains(focused());
        panel.hidden = true;
        opener.setAttribute('aria-expanded', 'false');
        if (had) {
            focused()?.blur();
            if (before?.isConnected) before.focus({ preventScroll: true });
        }
        before = null;
        return true;
    }
    const toggle = () => { if (!close()) open(); };
    // It closes for a press anywhere else, and when the keyboard goes on from it.
    document.addEventListener('pointerdown', (event) => {
        const path = event.composedPath();
        if (path.includes(panel) || path.includes(opener) || !close()) return;
        // (In the view it does no more than that, so what is selected stays so.)
        if (path[0].tagName === 'CANVAS' && path.includes(stage)) event.stopPropagation();
    }, { capture: true, signal });
    panel.addEventListener('focusout', ({ relatedTarget: next }) => { if (next && !panel.contains(next) && !opener.contains(next)) close(); });

    return { get on() { return isOn(); }, toggle, close, again() { if (isOn()) fill(); } };
}

/**
 * The list for a file that no viewer is for, such as text or a picture, so that ? and the
 * page's button do the same there. It has `listKeys`, the keys around the file, which
 * aren't done here. `isHere()` says whether the keys are for this part of the page.
 */
export function plainShortcuts({ stage, own, listKeys, isHere, signal }) {
    const viewer = { title: 'Viewer', keys: { Esc: ['Close this list'], '?': ['Show or hide this list'] } };
    const help = shortcuts({ stage, own, groups: () => [listKeys, viewer], signal });
    document.addEventListener('keydown', (event) => {
        if (isTyping(event.target)) return;
        if (isAsking(event)) {
            if (!help.on && !isHere()) return;
            if (!event.repeat) help.toggle();
        } else if (event.key !== 'Escape' || !help.close()) return;
        event.preventDefault();
        event.stopPropagation();
    }, { capture: true, signal });
}
