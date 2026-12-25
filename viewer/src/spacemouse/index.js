import { connect } from './driver.js';
import { follower, speedsOf } from './feel.js';
import { padOf, wantsFit } from './gamepad.js';
import { move } from './view.js';

// A 3Dconnexion SpaceMouse moves the 3D view, if there is one. Nothing shows
// that it can: there is no button and nothing to set. The ways are the browser's
// list of gamepads (gamepad.js), which never makes it ask for permission, and
// 3Dconnexion's driver (driver.js) on a Mac, where the driver keeps the device
// to itself. Chromium asks someone once before a page may reach that.
//
// All the viewers on a page share one, and it moves the one last pointed at.

// The driver also turns the cap into wheel turns, in programs it thinks don't
// know a SpaceMouse. They are dropped while it moves and this long after.
const QUIET = 150;
// How far the cap is pushed when someone is plainly using it. Less than that, as
// under a hand lying on it, moves the view but takes nothing from the mouse: the
// wheel, or a turn that the view cube started.
const HELD = 0.04;
// How often to look at a cap that rests: about as often as it is read. One that
// moves is looked at every frame.
const RESTING = 16;
// How long to look for the driver: a Mac without it never says so. Where the
// browser may be asking about it, there has to be time to answer.
const LOOK = 5000;
const ASKED = 120000;

// Whether a page may reach the driver: 'yes', 'no', or 'ask' where the browser
// may put it to someone first. Only Chromium on a Mac may: it has no other way
// there, while Firefox asks everyone, driver or not, and Safari never asks.
export async function driverAccess({ userAgentData, platform = '', maxTouchPoints = 0, vendor = '', permissions } = {}) {
    const system = userAgentData?.platform || platform;
    const mac = /^mac/i.test(system) && !(maxTouchPoints > 1); // an iPad says it is one
    // On Windows, Chrome and the like list it as a gamepad whether the driver
    // is there or not.
    if (!mac && (userAgentData || !/^win/i.test(system))) return 'no';
    const chromium = Boolean(mac && userAgentData);
    try {
        const { state } = await permissions.query({ name: 'loopback-network' });
        if (state === 'granted') return 'yes';
        return state === 'prompt' && chromium ? 'ask' : 'no';
    } catch {
        // One that doesn't know the name: a Chromium from before 145 may still
        // ask, under an older name that some of them crash on being asked about.
        if (chromium) return 'ask';
        return mac && /^Apple/.test(vendor) ? 'yes' : 'no';
    }
}

// `page` is the window, or what a test gives in its place.
export function createSpaceMouse(page = globalThis) {
    const { document, navigator } = page;
    const views = [];
    let [link, looking, lost, asked] = [null, false, false, false];
    let [frame, timer, last, moves, held, fitting, quietUntil] = [0, 0, 0, false, false, false, 0];

    // The view to move: not while another program is in front, as the cap is
    // for that one then.
    const current = () => (document.hasFocus() && !document.hidden ? views.find((view) => view.element.clientWidth > 0) || null : null);
    const moving = (on) => { quietUntil = on ? Infinity : page.performance.now() + QUIET; };

    // ---- among the gamepads: the moves are worked out here ----
    const speeds = follower();
    const hold = (on, view) => {
        if (on === held) return;
        held = on;
        if (on) view.begin();
        moving(on);
    };
    const rest = () => {
        speeds.stop();
        hold(false);
        moves = false;
    };
    function look(time) {
        [frame, timer] = [0, 0];
        const view = current();
        const pad = view && !link ? padOf(navigator) : null;
        // What wakes it again is `wake`.
        if (!pad) { rest(); return; }
        const fit = wantsFit(pad);
        if (fit && !fitting) { speeds.stop(); view.fit(); }
        fitting = fit;
        const asked = speedsOf(pad.axes);
        // It goes on a moment after the cap is let go.
        if (speeds.still && asked.every((speed) => !speed)) {
            rest();
            timer = page.setTimeout(() => look(page.performance.now()), RESTING);
            return;
        }
        hold(pad.axes.some((value) => Math.abs(value) > HELD), view);
        if (!moves) last = time;
        moves = true;
        // A page that was held up doesn't jump.
        const seconds = Math.min(0.1, Math.max(0, time - last) / 1000);
        last = time;
        if (seconds) {
            move(view, speeds.next(asked, seconds), seconds);
            view.redraw();
        }
        frame = page.requestAnimationFrame(look);
    }
    const wake = () => {
        link?.focus(Boolean(current()));
        if (!frame && !timer) look(page.performance.now());
    };

    // ---- through the driver ----
    async function findDriver() {
        if (link || looking) return;
        looking = true;
        const limit = new AbortController();
        let [made, giveUp] = [null, 0];
        try {
            const access = await driverAccess(navigator);
            // Someone who has waved the question away isn't asked again here.
            if (access === 'no' || (access === 'ask' && asked)) return;
            asked = access === 'ask';
            giveUp = page.setTimeout(() => limit.abort(new Error('timeout')), asked ? ASKED : LOOK);
            made = await connect({
                view: current,
                onMove: moving,
                onClose: () => { if (made && link === made) [link, lost] = [null, true]; },
                signal: limit.signal,
                page,
            });
            [link, lost, asked] = [made, false, false];
            wake();
        } catch {
            // There is none, and nothing to say about it.
        } finally {
            page.clearTimeout(giveUp);
            looking = false;
        }
    }

    let listening = false;
    function listen() {
        if (listening) return;
        listening = true;
        for (const event of ['focus', 'blur', 'gamepadconnected']) page.addEventListener(event, wake);
        document.addEventListener('visibilitychange', wake);
        // The driver started again, or the computer woke up.
        page.addEventListener('focus', () => { if (lost) findDriver(); });
        page.addEventListener('wheel', (event) => {
            if (page.performance.now() > quietUntil || !current()?.element.contains(event.target)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, { capture: true, passive: false });
    }

    return {
        // Lets it move `view` until `signal` ends.
        attach(view, signal) {
            const front = () => {
                if (views[0] === view) return;
                views.splice(views.indexOf(view), 1);
                views.unshift(view);
                wake();
            };
            listen();
            views.unshift(view);
            for (const event of ['pointerenter', 'pointerdown']) view.element.addEventListener(event, front, { signal });
            signal.addEventListener('abort', () => { views.splice(views.indexOf(view), 1); wake(); });
            wake();
            findDriver();
        },
    };
}

let shared = null;

// Lets a SpaceMouse move `view` (see view.js) until `signal` ends.
export function spaceMouse(view, signal) {
    shared ||= createSpaceMouse();
    shared.attach(view, signal);
}
