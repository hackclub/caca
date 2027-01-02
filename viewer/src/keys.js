// The viewers' keys. Each has a name, such as 'H', 'Shift+N', 'Page Up' or '+',
// as KiCad's own list of them has it. They are kept in groups, { title, keys },
// where `keys` has by its name what a key is for, in words, and what it does:
//
//   { title: 'View', keys: { Home: ['Fit the view', () => fit()] } }
//
// A press goes by that, and so does the list of shortcuts (shortcuts.js). What only
// the list needs, such as a drag, has no second part.

const NAMES = { PageUp: 'Page Up', PageDown: 'Page Down', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };

/** What a key is called, whatever is held with it. */
export const nameOf = (key) => NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key);

/** What was pressed, by its name. Cmd counts as Ctrl. */
export function keyOf(event) {
    // (AltGr is how some keyboards type a ~, and isn't Alt.)
    const graph = event.getModifierState?.('AltGraph');
    const [ctrl, alt] = [!graph && (event.ctrlKey || event.metaKey), !graph && event.altKey];
    let { key } = event;
    // (With Alt, a Mac types another character than the key has on it.)
    const plain = alt && /^(?:Digit|Key)(.)$/.exec(event.code ?? '')?.[1];
    if (plain) key = plain;
    const isSign = key.length === 1 && !/[a-z]/i.test(key);
    // (What Shift does to a sign is in the sign.)
    const shift = event.shiftKey && !(isSign && !plain);
    return [ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift', nameOf(key)].filter(Boolean).join('+');
}

/** Whether what has the keyboard takes what is typed. */
export const isTyping = (target) => (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && !/^(range|checkbox)$/.test(target.type)) || Boolean(target.isContentEditable);

/**
 * Whether what a key was pressed in moves by that key itself, as a slider, the edge of a
 * list, the timeline's marker and the list of shortcuts do. A list of files has the arrows.
 */
export const movesBy = (target, key) => Boolean((/^(Arrow|Page|Home$|End$)/.test(key) && target.closest?.('input[type="range"], [role="separator"], [role="menu"], audio, video, .cad-marker, .cad-shortcuts'))
    || (/^Arrow/.test(key) && target.closest?.('.cad-files-pane')));

/** What the key of that name does, by the first of `groups` that has it do anything. */
export const doing = (groups, name) => groups.map(({ keys }) => keys[name]?.[1]).find(Boolean);

/**
 * Whether a ? was typed, with whatever the keyboard has it on: Shift or AltGr with
 * another key. An Arabic keyboard has its own, and so has a Chinese one.
 */
export const isAsking = (event) => /^[?؟？]$/.test(event.key) && Boolean(event.getModifierState?.('AltGraph') || !(event.ctrlKey || event.metaKey));

/** Whether a / was typed, which many keyboards have on Shift with another key. */
export const isSearching = (event) => event.key === '/' && Boolean(event.getModifierState?.('AltGraph') || !(event.ctrlKey || event.metaKey || event.altKey));
