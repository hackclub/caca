import { roomFor } from '../dom.js';
import { fitView, toWorld } from './render.js';

// Pan, zoom and pinch for a canvas, from FART (see boards/NOTICES.md). A frame that
// took too long is not redrawn during the gesture: the last full frame is scaled into
// place instead, over a picture of the whole design for the edges, until it is
// stretched too far, and the design is drawn again once the pointer rests. How long a
// frame takes is judged by the gaps between the frames after it, since a canvas does
// most of its drawing after the calls return.

const SLOW_FRAME = 24;
const SETTLE = 140;
const OVERVIEW = 400;
const CLICK_SLOP = 4;
// Frames watched after each full paint to see how long the browser really took to show it.
const PACE_FRAMES = 5;
// A gap this long means the tab was hidden, not that the frame was slow.
const PACE_GAP = 3000;
const EASE = 180;
// What a press of a key zooms by, and how much of the view it moves.
const KEY_ZOOM = 1.5;
const KEY_PAN = 0.1;

// What the mouse does to the view, for the list of shortcuts (../shortcuts.js).
export const MOVING = {
    Drag: ['Move the view, with any button'],
    Wheel: ['Zoom'],
    'Shift+Wheel': ['Move sideways'],
    'Shift+Right click': ["The browser's own menu"],
};

// `look()` says what there is to draw now: { surface, bounds, flipped, background,
// draw(view) }. `side` is the list that floats over the left, and `click(x, y, view)`
// is given a point in the design.
export function space(canvas, { look, side, click, signal }) {
    let view = null;
    let frame = 0;
    let settle = 0;
    let drawMs = 0;
    let ease = 0;
    // How much of the way that has left.
    let toGo = 0;
    let moving = false;
    // Still showing the whole design as fitted, so a resize fits it again rather
    // than keeping the old pan.
    let fitted = false;
    // What the list had of it then.
    let beside = 0;
    const left = () => roomFor(side, canvas.clientWidth);
    let size = { width: 0, height: 0 };
    const pace = { ms: 0, worst: 0, left: 0, last: 0, frame: 0 };
    const overview = { stale: true, timer: 0 };

    const frameMs = () => Math.max(drawMs, pace.ms);
    const isSlow = () => frameMs() > SLOW_FRAME;

    function watchPace(start) {
        if (pace.left === 0) Object.assign(pace, { last: start, worst: 0 });
        pace.left = PACE_FRAMES;
        const tick = (now) => {
            pace.frame = 0;
            if (pace.left === 0) return;
            const gap = now - pace.last;
            pace.last = now;
            if (gap > PACE_GAP) { pace.left = 0; return; }
            pace.worst = Math.max(pace.worst, gap);
            pace.ms = Math.max(pace.ms, pace.worst);
            if (--pace.left === 0) pace.ms = pace.worst;
            else pace.frame = requestAnimationFrame(tick);
        };
        if (!pace.frame) pace.frame = requestAnimationFrame(tick);
    }

    function paint(quick) {
        const { surface, draw, background, bounds } = look();
        if (!view || !surface.width || !surface.height) return;
        if (quick && isSlow()) {
            const scale = surface.keptScale(view);
            const stretch = frameMs() > 100 ? 4 : 2;
            if (scale !== null && scale > 1 / stretch && scale < stretch && surface.drawKept(view, background)) return;
        }
        const start = performance.now();
        draw(view);
        drawMs = performance.now() - start;
        watchPace(start);
        // A design can be quick zoomed in and slow zoomed out, so the overview is
        // kept whenever the design changes.
        if (moving) {
            if (isSlow()) surface.keepFrame();
        } else if (overview.stale) {
            clearTimeout(overview.timer);
            overview.timer = setTimeout(() => {
                if (moving || !view || look().surface !== surface || !surface.width) return;
                surface.keepOverview(fitView(bounds, surface.width, surface.height, view.flipped), draw);
                overview.stale = false;
            }, OVERVIEW);
        }
    }

    // The full redraw once the gesture rests, later for a slower design so a pause
    // between scrolls doesn't start one.
    function settleLater() {
        clearTimeout(settle);
        settle = setTimeout(() => { moving = false; paint(false); }, Math.max(SETTLE, Math.min(frameMs() * 2, 1200)));
    }

    function request(quick = false) {
        if (!quick) overview.stale = true;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => paint(quick));
        if (quick) settleLater();
    }

    function startGesture() {
        fitted = false;
        if (moving) return;
        moving = true;
        if (isSlow()) look().surface.keepFrame();
    }

    const stopEasing = () => { cancelAnimationFrame(ease); ease = 0; };
    // Glides to a view: the zoom changes evenly and the middle of the screen moves
    // with it, slowing towards the end.
    function easeTo(target) {
        stopEasing();
        const from = view;
        const { width, height } = look().surface;
        if (!from || from.flipped !== target.flipped || matchMedia('(prefers-reduced-motion: reduce)').matches) {
            view = target;
            request();
            return;
        }
        // (The middle in the view's own terms, which a flipped one has mirrored.)
        const middle = (v) => ({ x: (width / 2 - v.panX) / v.zoom, y: (height / 2 - v.panY) / v.zoom });
        const a = middle(from);
        const b = middle(target);
        toGo = 1;
        startGesture();
        const start = performance.now();
        const step = (now) => {
            const t = Math.min(1, Math.max(0, (now - start) / EASE));
            const e = 1 - (1 - t) ** 3;
            const zoom = from.zoom * (target.zoom / from.zoom) ** e;
            const x = a.x + (b.x - a.x) * e;
            const y = a.y + (b.y - a.y) * e;
            view = { zoom, panX: width / 2 - x * zoom, panY: height / 2 - y * zoom, flipped: target.flipped };
            paint(true);
            settleLater();
            toGo = 1 - e;
            ease = t < 1 ? requestAnimationFrame(step) : 0;
        };
        ease = requestAnimationFrame(step);
    }

    function fit(smooth = false) {
        const { surface, bounds, flipped } = look();
        if (!surface.width || !surface.height) return;
        beside = left();
        const target = fitView(bounds, surface.width, surface.height, flipped, 0.05, beside);
        if (smooth) easeTo(target);
        else {
            stopEasing();
            view = target;
            request();
        }
        fitted = true;
    }

    function zoomAt(sx, sy, factor) {
        if (!view) return;
        stopEasing();
        startGesture();
        const zoom = Math.max(1e-3, Math.min(1e5, view.zoom * factor));
        const real = zoom / view.zoom;
        const x = view.flipped ? look().surface.width - sx : sx;
        view = { ...view, zoom, panX: x - (x - view.panX) * real, panY: sy - (sy - view.panY) * real };
        request(true);
    }

    function panBy(dx, dy) {
        if (!view) return;
        stopEasing();
        startGesture();
        view = { ...view, panX: view.panX + (view.flipped ? -dx : dx), panY: view.panY + dy };
        request(true);
    }

    // Shows a part of the design, no more than so much closer than now.
    function zoomTo(bounds, margin = 0.3) {
        const { surface } = look();
        if (!view || !surface.width) return;
        const near = fitView(bounds, surface.width, surface.height, view.flipped, margin, left());
        const zoom = Math.min(near.zoom, view.zoom * 8);
        const [cx, cy] = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
        const middle = (surface.width + (view.flipped ? -left() : left())) / 2;
        easeTo({ zoom, panX: middle - cx * zoom, panY: surface.height / 2 - cy * zoom, flipped: view.flipped });
        fitted = false;
    }

    // Where the pointer is over the canvas, for keys that go by it, or else the
    // middle of what the list leaves.
    let over = null;
    const aim = () => over ?? { x: (look().surface.width + left()) / 2, y: look().surface.height / 2 };
    const keys = {
        zoom(by) { const { x, y } = aim(); zoomAt(x, y, KEY_ZOOM ** by); },
        pan(x, y) { panBy(x * look().surface.width * KEY_PAN, y * look().surface.height * KEY_PAN); },
        // Brings what is under the pointer to the middle.
        centre() {
            if (!view || !over) return;
            const { surface: { width, height } } = look();
            const dx = (width + left()) / 2 - over.x;
            easeTo({ ...view, panX: view.panX + (view.flipped ? -dx : dx), panY: view.panY + height / 2 - over.y });
            fitted = false;
        },
        // The point of the design under the pointer, as `click` is given one.
        under() { return view && over ? { ...toWorld(view, look().surface.width, over.x, over.y), view } : null; },
    };

    const observer = new ResizeObserver(() => {
        const { width, height } = canvas.getBoundingClientRect();
        // (Hidden, not shrunk.)
        if (!width || !height) return;
        const before = size;
        size = { width, height };
        look().surface.resize(width, height);
        if (!view || fitted) { fit(); return; }
        // What was in the middle stays there.
        view = { ...view, panX: view.panX + (width - before.width) / 2, panY: view.panY + (height - before.height) / 2 };
        request();
    });
    observer.observe(canvas);
    // The list dragged wider or narrower: what was fitted beside it still is.
    const listObserver = new ResizeObserver(() => {
        if (!view || !fitted || !canvas.clientWidth || left() === beside) return;
        const { surface, bounds, flipped } = look();
        stopEasing();
        startGesture();
        beside = left();
        view = fitView(bounds, surface.width, surface.height, flipped, 0.05, beside);
        fitted = true;
        request(true);
    });
    listObserver.observe(side);

    // ---- the pointer ----

    const pointers = new Map();
    let down = null;
    let pinch = 0;
    const local = (event) => {
        const box = canvas.getBoundingClientRect();
        return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const on = (name, does, options) => canvas.addEventListener(name, does, { signal, ...options });
    on('wheel', (event) => {
        event.preventDefault();
        const { x, y } = local(event);
        if (event.shiftKey) { panBy(-(event.deltaY || event.deltaX), 0); return; }
        const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
        zoomAt(x, y, Math.exp((-event.deltaY * scale) / 500));
    }, { passive: false });
    on('pointerdown', (event) => {
        // (Any of a mouse's three buttons moves the view, the right one as in KiCad.)
        if (event.pointerType === 'mouse' && event.button > 2) return;
        canvas.setPointerCapture(event.pointerId);
        const p = local(event);
        pointers.set(event.pointerId, p);
        down = pointers.size === 1 && event.button === 0 ? { ...p, id: event.pointerId } : null;
        if (pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            pinch = Math.hypot(a.x - b.x, a.y - b.y);
        }
    });
    // The browser's own menu would open over that. With Shift it still does.
    on('contextmenu', (event) => { if (!event.shiftKey) event.preventDefault(); });
    on('pointerleave', () => { over = null; });
    on('pointermove', (event) => {
        if (event.pointerType !== 'touch') over = local(event);
        const before = pointers.get(event.pointerId);
        if (!before) return;
        const p = local(event);
        if (down && Math.hypot(p.x - down.x, p.y - down.y) < CLICK_SLOP) return;
        down = null;
        pointers.set(event.pointerId, p);
        if (pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            const distance = Math.hypot(a.x - b.x, a.y - b.y);
            if (pinch > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, distance / pinch);
            pinch = distance;
            panBy((p.x - before.x) / 2, (p.y - before.y) / 2);
            return;
        }
        canvas.classList.add('is-dragging');
        panBy(p.x - before.x, p.y - before.y);
    });
    const up = (event) => {
        if (down?.id === event.pointerId && event.type === 'pointerup' && view) {
            const at = toWorld(view, look().surface.width, ...Object.values(local(event)));
            click(at.x, at.y, view);
        }
        pointers.delete(event.pointerId);
        canvas.classList.remove('is-dragging');
        down = null;
        if (pointers.size < 2) pinch = 0;
    };
    on('pointerup', up);
    on('pointercancel', up);

    signal.addEventListener('abort', () => {
        observer.disconnect();
        listObserver.disconnect();
        for (const one of [frame, ease, pace.frame]) cancelAnimationFrame(one);
        clearTimeout(settle);
        clearTimeout(overview.timer);
    });

    return {
        ...keys,
        request,
        fit,
        // Whether it is on its way to a view by itself, as far as anyone sees: the last of it
        // is too slow for that.
        isEasing: () => ease !== 0 && toGo > 0.03,
        zoomTo,
        // A new surface on the same canvas, such as another sheet's.
        renew() {
            const { surface } = look();
            if (size.width) surface.resize(size.width, size.height);
            fit();
        },
        // Follows a board turned over, about the middle of the view.
        turn() {
            if (!view) return;
            view = { ...view, flipped: look().flipped };
            if (fitted) fit(); else request();
        },
    };
}
