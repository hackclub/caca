import { el } from './dom.js';

// How fast the history plays, as a menu on the play button's right click (and
// what stands for one: a long press, or the keyboard's menu key). The choice
// is kept for the next design, on every page of the site.
const KEY = 'cad-play-speed';
const SPEEDS = [0.5, 1, 2, 4, 8, 16, 32];

function saved() {
    try {
        const speed = Number(localStorage.getItem(KEY));
        return SPEEDS.includes(speed) ? speed : 1;
    } catch {
        return 1; // storage is off
    }
}

// Puts the menu in `holder`, above `opener`. Gives a function that tells the
// speed. `escapes` are what Esc closes, and `signal` ends it all.
export function speedMenu({ opener, holder, escapes, signal }) {
    let speed = saved();
    const menu = el('span', 'cad-menu cad-speed-menu');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Play speed');
    menu.hidden = true;
    const heading = el('span', 'cad-menu-title', 'Speed');
    heading.setAttribute('aria-hidden', 'true');
    const items = SPEEDS.map((value) => {
        const item = el('button', 'cad-menu-item', `${value}×`);
        item.type = 'button';
        item.setAttribute('role', 'menuitemradio');
        item.addEventListener('click', () => {
            speed = value;
            try { localStorage.setItem(KEY, String(value)); } catch { /* kept until the viewer closes */ }
            close();
        });
        return item;
    });
    menu.append(heading, ...items);
    holder.append(menu);

    const open = () => {
        items.forEach((item, k) => item.setAttribute('aria-checked', String(SPEEDS[k] === speed)));
        menu.style.left = `${opener.offsetLeft}px`;
        // In a low viewer it scrolls, rather than reach past the top.
        const room = opener.getBoundingClientRect().top - (opener.closest('.cad-root')?.getBoundingClientRect().top || 0) - 8;
        menu.style.maxHeight = `${Math.max(90, room)}px`;
        menu.hidden = false;
        items[SPEEDS.indexOf(speed)].focus({ preventScroll: true });
    };
    const close = () => {
        const inside = menu.contains(document.activeElement);
        menu.hidden = true;
        if (inside) opener.focus({ preventScroll: true });
    };
    opener.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        open();
    });
    menu.addEventListener('contextmenu', (event) => event.preventDefault());
    menu.addEventListener('keydown', (event) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (event.key === 'Tab') close();
        if (!step) return;
        event.preventDefault();
        event.stopPropagation();
        const at = items.indexOf(document.activeElement);
        items[(at + step + items.length) % items.length].focus({ preventScroll: true });
    });
    document.addEventListener('pointerdown', (event) => {
        if (!menu.hidden && !menu.contains(event.target)) menu.hidden = true;
    }, { capture: true, signal });
    escapes.push(() => {
        if (menu.hidden) return false;
        close();
        return true;
    });
    return () => speed;
}
