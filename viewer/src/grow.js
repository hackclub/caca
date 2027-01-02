// A dialog whose height follows what is in it, smoothly.

const TIME = 120;
// As dialogs open (viewer.css).
const EASE = 'cubic-bezier(0.2, 0.9, 0.3, 1)';

const isStill = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Has `panel`, a .cad-dialog, grow and shrink to a new height when what is in it changes, while
 * it is open. Filled again under the same title, it is still scrolled as far as it was. Until
 * `signal`, if that is given. `page` is the window, or a test's own.
 */
export function growing(panel, { signal, page = globalThis } = {}) {
    if (!page.MutationObserver) return;
    const part = (name) => panel.querySelector(`.cad-dialog-${name}`);
    // How high it was, or null while it is closed.
    let height = null;
    let motion = null;
    let [body, title, scrolled] = [null, '', 0];

    function stop() {
        motion?.cancel();
        motion = null;
        panel.classList.remove('is-growing');
    }
    // (This is told before anything of the change is seen.)
    function changed() {
        if (panel.hidden) {
            stop();
            [height, body, title, scrolled] = [null, null, '', 0];
            return;
        }
        // On its way already, it goes on from there.
        const from = motion ? panel.offsetHeight : height;
        stop();
        height = panel.offsetHeight;
        const [was, name] = [body, part('title')?.textContent ?? ''];
        body = part('body');
        if (body !== was) {
            if (name !== title) scrolled = 0;
            else if (body && scrolled) body.scrollTop = scrolled;
        }
        title = name;
        if (from === null || Math.abs(height - from) < 1 || !panel.animate || isStill()) return;
        // What fits once it is there needs no scrollbar on the way.
        if (body && body.scrollHeight <= body.clientHeight) panel.classList.add('is-growing');
        const now = panel.animate([{ height: `${from}px` }, { height: `${height}px` }], { duration: TIME, easing: EASE });
        motion = now;
        now.onfinish = () => { if (motion === now) stop(); };
    }

    const contents = new page.MutationObserver(changed);
    contents.observe(panel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    // The room for it changes too, which it follows at once.
    const room = page.ResizeObserver && new page.ResizeObserver(() => { if (height !== null && !motion) height = panel.offsetHeight; });
    room?.observe(panel);
    panel.addEventListener('scroll', ({ target }) => { if (target === body) scrolled = body.scrollTop; }, { capture: true, passive: true, signal });
    signal?.addEventListener('abort', () => { contents.disconnect(); room?.disconnect(); stop(); });
    changed();
}
