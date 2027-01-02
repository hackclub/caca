// The movement of a button's icon: from one to another, and where it is pressed.

// How long they take, in milliseconds.
const TURN = 350;
// For what the view does at a press, and the icon of that button: all but at once.
export const SWITCH = 120;
const [OUT, BACK] = [140, 200];
const EYE = 90;

/** How far it is after that share of the time: slow at both ends. */
export const paced = (t) => t * t * (3 - 2 * t);

const isStill = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)/g;
const shapeOf = (words) => words.replace(NUMBER, '#');

/** The words of an attribute on the way from one to another of the same form, as in a path. */
export function between(from, to, share) {
    const ends = to.match(NUMBER) || [];
    let k = 0;
    // (With a space, as two that come closer may no longer have a sign between them.)
    return from.replace(NUMBER, (one) => ` ${+(+one + (ends[k++] - one) * share).toFixed(3)}`).trim();
}

const running = new WeakMap();
/**
 * Gives a button another icon. Where the two are drawn with the same pieces, those move and
 * fade from the one to the other, over that many milliseconds.
 */
export function morph(node, icon, time = TURN) {
    const slot = node.querySelector('.cad-icon');
    if (!slot) return;
    const next = slot.ownerDocument.createElement('span');
    next.innerHTML = icon;
    const [now, then] = [slot, next].map((one) => [...one.querySelectorAll('*')]);
    const id = {};
    running.set(slot, id);
    const changes = now.length !== then.length ? null : now.flatMap((one, k) => [...then[k].attributes].map(({ name, value }) => ({ one, name, from: one.getAttribute(name) ?? '', to: value })));
    if (!changes || changes.some(({ from, to }) => shapeOf(from).replace(/ /g, '') !== shapeOf(to).replace(/ /g, '')) || isStill()) {
        slot.innerHTML = icon;
        return;
    }
    const moving = changes.filter(({ from, to }) => from !== to);
    if (!moving.length) return;
    const start = performance.now();
    const frame = () => {
        if (running.get(slot) !== id) return;
        const t = Math.min(1, (performance.now() - start) / time);
        const share = paced(t);
        for (const { one, name, from, to } of moving) one.setAttribute(name, t < 1 ? between(from, to, share) : to);
        if (t < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
}

const open = new WeakMap();
/**
 * Has a button's icon grow, stay so for as long as `isMoving()`, and then shrink back. `page`
 * is the window, or a test's own.
 */
export function holdOut(node, isMoving = () => false, page = globalThis) {
    const icon = node?.querySelector('.cad-icon svg');
    if (!icon?.animate || isStill()) return;
    const big = { transform: 'scale(1.3)' };
    const was = open.get(icon);
    // (Used again before it is back, it is out already.)
    const out = was?.out || icon.animate([{ transform: 'none' }, big], { duration: OUT, easing: 'ease-out', fill: 'forwards' });
    const now = { out };
    open.set(icon, now);
    const start = page.performance.now();
    const look = () => {
        if (open.get(icon) !== now) return;
        if (page.performance.now() - start < OUT || isMoving()) { page.requestAnimationFrame(look); return; }
        open.delete(icon);
        icon.animate([big, { transform: 'none' }], { duration: BACK, easing: 'ease-in-out' });
        out.cancel();
    };
    page.requestAnimationFrame(look);
}

/** Has a button's icon tip over halfway and stand up again, as what it turns does. */
export function tip(node) {
    const icon = node?.querySelector('.cad-icon svg');
    if (!icon?.animate || isStill()) return;
    const [up, down] = [{ transform: 'none', easing: 'ease-in-out' }, { transform: 'rotate(45deg)', easing: 'ease-in-out' }];
    icon.animate([up, { ...down, offset: 0.4 }, { ...down, offset: 0.55 }, up], { duration: SWITCH });
}

/**
 * Has the eye in a button go over to how `change` leaves it: hidden, its pupil shrinks away while
 * gaps open in its outline, and shown, the other way round. An icon of the page's own that has
 * no eye just changes.
 */
export function moveEye(node, change, styleOf = globalThis.getComputedStyle) {
    const [eye, pupil] = ['.cad-i-eye', '.cad-i-pupil'].map((name) => node.querySelector(name));
    if (!eye?.animate || !pupil || isStill()) { change(); return; }
    const colours = () => [styleOf(eye).stroke, styleOf(pupil).fill];
    const before = colours();
    change();
    const after = colours();
    const isShown = node.getAttribute('aria-pressed') === 'true';
    const inOrder = (shown, hidden) => (isShown ? [hidden, shown] : [shown, hidden]);
    const timing = { duration: EYE, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' };
    const gaps = inOrder('3px 0px', '1.5px 1.5px');
    eye.animate([before, after].map(([stroke], k) => ({ stroke, strokeDasharray: gaps[k] })), timing);
    // (Hidden, it has no colour of its own to shrink in.)
    const [, fill] = isShown ? after : before;
    pupil.animate(inOrder('scale(1)', 'scale(0)').map((transform) => ({ transform, transformOrigin: '8px 8px', fill })), timing);
}
