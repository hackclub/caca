// The theme picked with the button in the bar, kept for next time. Auto follows
// the system. themes.css holds the themes, and style.css the button's icon.
const KEY = 'caca-theme';
// Each theme's name in themes.css and on the button, in the order that presses
// go through them.
const THEMES = [['dark', 'night'], ['light', 'day'], ['', 'auto (follows your system)']];
const button = document.getElementById('theme');
let at = 0;

function show() {
    const [name, words] = THEMES[at];
    if (name) document.documentElement.dataset.theme = name; else delete document.documentElement.dataset.theme;
    button.dataset.picked = name || 'auto';
    button.title = `Theme: ${words}`;
    button.setAttribute('aria-label', button.title);
}

let saved = '';
try { saved = localStorage.getItem(KEY) || ''; } catch { /* storage is off */ }
at = THEMES.findIndex(([name]) => name === saved);
if (at < 0) at = THEMES.findIndex(([name]) => !name);
show();
button.addEventListener('click', () => {
    at = (at + 1) % THEMES.length;
    button.classList.add('was-pressed');
    show();
    try { localStorage.setItem(KEY, THEMES[at][0]); } catch { /* kept until the page closes */ }
});
