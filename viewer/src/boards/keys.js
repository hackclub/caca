// KiCad's keys for looking around, in the names and groups of ../keys.js. The ones
// for editing do nothing here.

import { doing, keyOf } from '../keys.js';

// Held down, these would only flicker.
const ONCE = new Set(['F', 'Shift+F', 'H', 'M', 'V', '`', 'Ctrl+Shift+M', 'Alt+3']);

/** Does what a press is for, by `groups`. Whether it was for anything. */
export function press(event, groups) {
    const name = keyOf(event);
    const does = doing(groups, name);
    if (!does) return false;
    if (!event.repeat || !ONCE.has(name)) does();
    return true;
}

// The keys that any drawing has. `ground` is space.js's, and `grid` is grid.js's.
// `fit()` is what the Fit button does, and `home` is what else fits the view.
export function viewKeys(ground, grid, fit, home = ['Fit the view', fit]) {
    const pan = (dx, dy) => ['Move the view', () => ground.pan(dx, dy)];
    return {
        title: 'View',
        keys: {
            F: ['Fit the view', fit],
            Home: ['Fit the view', fit],
            'Ctrl+Home': home,
            F1: ['Zoom in', () => ground.zoom(1)],
            F2: ['Zoom out', () => ground.zoom(-1)],
            F4: ['Centre what is under the pointer', () => ground.centre()],
            'Shift+Up': pan(0, 1),
            'Shift+Down': pan(0, -1),
            'Shift+Left': pan(1, 0),
            'Shift+Right': pan(-1, 0),
            N: ['Next grid size', () => grid.next(1)],
            'Shift+N': ['Grid size before', () => grid.next(-1)],
        },
    };
}
