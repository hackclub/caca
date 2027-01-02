// What folds away under a line of its own slides open and shut.

const TIME = 40;

const isStill = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const sliding = new WeakMap();

/**
 * How high `box` is with only `head` of it to see, and with all of it that there is room for;
 * and how far what is in it is scrolled past the head, which stays in sight.
 */
export function heightsOf(box, head, { styleOf = getComputedStyle, room = globalThis.innerHeight } = {}) {
    const style = styleOf(box);
    const size = (...names) => names.reduce((sum, name) => sum + (parseFloat(style[name]) || 0), 0);
    const [whole, line] = [box.getBoundingClientRect(), head.getBoundingClientRect()];
    const before = size('borderTopWidth', 'paddingTop');
    const after = size('borderBottomWidth', 'paddingBottom');
    const past = Math.max(0, line.top - whole.top - before);
    // (What is further down than can be seen would only make it seem to wait.)
    let [end, pane] = [room, null];
    for (let node = box.parentElement; node; node = node.parentElement) {
        const { overflowY } = styleOf(node);
        if (overflowY === 'visible') continue;
        end = Math.min(end, node.getBoundingClientRect().bottom);
        if (!pane && overflowY !== 'hidden' && overflowY !== 'clip') pane = node;
    }
    const shut = before + line.height + after;
    return { shut, open: Math.max(shut, Math.min(whole.height - past, end - whole.top - past)), past, pane, inner: style.boxSizing === 'border-box' ? 0 : before + after };
}

/**
 * Slides `box` open or shut, down to its `head`. What is in it has to be laid out already, and
 * to stay so while it has the class is-closing. `settle(open)` is told once it is there, which
 * is at once where nothing is to move. Another go on the way turns it round.
 */
export function slide(box, head, open, settle = () => {}) {
    const was = sliding.get(box);
    box.classList.toggle('is-closing', !open);
    if (was) {
        if (was.open !== open) { was.open = open; was.motion.reverse(); }
        return;
    }
    const going = { open, then: [], motion: null };
    const end = () => {
        sliding.delete(box);
        box.classList.remove('is-closing', 'is-sliding');
        settle(going.open);
        for (const then of going.then) then();
    };
    const sizes = box.animate && !isStill() ? heightsOf(box, head) : null;
    if (!sizes || sizes.open - sizes.shut < 1) return end();
    sliding.set(box, going);
    box.classList.add('is-sliding');
    const [from, to] = (open ? [sizes.shut, sizes.open] : [sizes.open, sizes.shut]).map((height) => ({ height: `${height - sizes.inner}px` }));
    going.motion = box.animate([from, to], { duration: TIME, easing: 'ease-out' });
    // Scrolled down, it closes from what is in sight.
    const { past, pane } = sizes;
    if (past && pane) { box.scrollTop = past; pane.scrollTop -= past; }
    going.motion.onfinish = () => {
        end();
        if (past && pane && going.open) pane.scrollTop += past;
    };
}

/** Calls `then` once `box` is still, which may be now. */
export function onceStill(box, then) {
    const going = sliding.get(box);
    if (going) going.then.push(then);
    else then();
}

/** Has a second press in a row on `node` only press it again, and not select the text there. */
export function keepUnselected(node) {
    node.addEventListener('mousedown', (event) => { if (event.detail > 1) event.preventDefault(); });
}

/** Has a <details> slide when its summary is pressed. */
export function foldable(details) {
    const head = details.querySelector('summary');
    keepUnselected(head);
    head.addEventListener('click', (event) => {
        // (A link in it is still a link.)
        if (event.defaultPrevented || event.target.closest?.('a, button, input')) return;
        event.preventDefault();
        const open = !details.open || details.classList.contains('is-closing');
        details.open = true;
        slide(details, head, open, (isOpen) => { details.open = isOpen; });
    });
    return details;
}
