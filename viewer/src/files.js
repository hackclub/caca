import { boardFiles, boardOf, isBoardFile, modelFinder } from './boards/files.js';
import { el, showText } from './dom.js';
import { foldable } from './fold.js';
import { filesSidebar } from './files-sidebar.js';
import { iconSet } from './icons.js';
import { kritaPicture } from './krita.js';
import { player } from './media.js';
import { isSearching, isTyping } from './keys.js';
import { betaTag, kindOf } from './programs.js';
import { progressLine } from './progress-line.js';
import { looksLikeText, saysDesign, textOf } from './sniff.js';
import { plainShortcuts } from './shortcuts.js';
import { mount } from './viewer.js';

// Files that come together, such as an archive's: a list of them by folder,
// and a preview of the picked one. An entry is one of unc's collection
// entries: { path, name, size, encrypted, format, bytes(), open(options) }. Its
// size can be null, where the page doesn't know it yet. One that is a file on
// the computer can have blob() too, which gives it without reading it all.

// Text is shown as it is, up to this much; past it, the start of it.
const TEXT_LIMIT = 512 * 1024;
// A page that lays out tables gets up to this much of one, since it need only
// draw the rows in view.
const TABLE_LIMIT = 200 * 1024 * 1024;
// A file with an ending that isn't known is unpacked to see if it is text, when
// it is no bigger than this.
const UNKNOWN_LIMIT = 64 * 1024 * 1024;
const UNKNOWN = { label: null, text: true, unknown: true };
// With more files than this, a closed folder's are only put in the page when it
// is opened.
const MANY = 2000;
// A zip bigger than this doesn't fit in the page's memory in one piece.
const ARCHIVE_LIMIT = 2e9;
const linesOf = (text) => {
    const lines = text.replace(/\n$/, '').split('\n').length;
    return `${lines} line${lines === 1 ? '' : 's'}`;
};
const howShown = (entry) => kindOf(entry.name) || (entry.size <= UNKNOWN_LIMIT ? UNKNOWN : null);

const blobOf = async (entry) => (entry.blob ? entry.blob() : new Blob([await entry.bytes()]));

export function sizeText(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(0)} KB`;
    if (bytes < 1024 * 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1048576)).toFixed(1)} GB`;
}

// Previews one entry in `host`: a design in the viewer, a text file as text, a
// picture as a picture, and sound and video in a player, under a line with its name and a download
// button. `options.onSummary` is told that line's text and, as { beta }, whether
// this kind of file is only newly read. `options` go to the viewer, but for `renderText(entry, text, entries)`, which
// gives an element to show a text file in, { element, summary } to say more of it
// than how many lines it has, or null to show it as it is. A file of no kind
// known here is shown if it turns out to be text. Returns { destroy() }, or null
// when this kind of file has no preview. `entries` are the files it came with: a
// circuit board can take several, such as one for each layer.
export function previewEntry(host, entry, options = {}, entries = [entry]) {
    const kind = howShown(entry);
    if (!kind) return null;
    const icons = iconSet(options.icons);
    host.classList.add('cad-root');
    const box = el('div', 'cad-file');
    const head = el('div', 'cad-file-head');
    const note = el('span', 'cad-file-summary');
    let beta = false;
    const say = (text) => { showText(note, text); options.onSummary?.(text, { beta }); };
    head.append(el('span', 'cad-file-name', entry.path), note, saveButton(entry, icons));
    box.append(head);
    host.replaceChildren(box);
    let gone = false;
    let url = null;
    let viewer = null;
    let stop = null;
    const closing = new AbortController();
    const handle = {
        destroy() {
            if (gone) return;
            gone = true;
            viewer?.destroy();
            stop?.();
            closing.abort();
            if (url) URL.revokeObjectURL(url);
            box.remove();
        },
    };

    // (Only among other files, which there are keys for.)
    const plain = () => {
        if (!options.listKeys) return;
        const isHere = () => options.fullPage === false || host.matches(':hover') || host.contains(document.activeElement);
        plainShortcuts({ stage: box, own: options.shortcutsButton, listKeys: options.listKeys, isHere, signal: closing.signal });
    };
    const showDesign = () => {
        const stage = el('div', 'cad-file-stage');
        box.append(stage);
        beta = Boolean(kind.beta);
        if (beta) {
            note.before(betaTag('cad-files-tag is-beta'));
            // Said now, as a file that doesn't open has no summary.
            options.onSummary?.('', { beta });
        }
        viewer = mount(stage, { app: kind.app, open: (asked) => entry.open(asked), ...options, onSummary: say });
    };
    if (kind.app && !kind.orText) {
        showDesign();
        return handle;
    }

    if (kind.cannot) {
        box.append(el('p', 'cad-files-status', kind.cannot));
        plain();
        return handle;
    }

    say(options.starting || 'Unpacking…');
    const failed = (error) => { if (!gone) say(`Couldn't read this file: ${error.message}.`); };
    // The board viewer is only loaded for a board.
    const showBoard = async (own) => {
        const { mountBoard } = await import('./boards/index.js');
        if (gone) return;
        const stage = el('div', 'cad-file-stage');
        box.append(stage);
        const read = (other) => (other === entry && own ? own : other.bytes());
        viewer = mountBoard(stage, { ...options, what: kind.board, view: kind.view, load: () => boardFiles(entry, entries, kind, read), models: { ...options.partModels, find: modelFinder(entry, entries) }, onSummary: say });
    };
    if (kind.board && !kind.text) {
        showBoard().catch(failed);
        return handle;
    }
    if (kind.text || kind.orText) {
        const body = el('pre', 'cad-file-text');
        // The page's own way to show some text, if it has one for this file.
        const laidOut = async (text) => {
            const shown = await Promise.resolve(options.renderText?.(entry, text, entries)).catch(() => null);
            return shown && !shown.element ? { element: shown } : shown;
        };
        entry.bytes().then(async (bytes) => {
            if (gone) return;
            if (kind.board && isBoardFile(kind, bytes)) { await showBoard(bytes); return; }
            if (kind.app && (saysDesign(bytes) || !looksLikeText(bytes.subarray(0, TEXT_LIMIT), bytes.length > TEXT_LIMIT))) { showDesign(); return; }
            box.append(body);
            plain();
            // A long table would take a while to show as text first.
            if (kind.table && options.renderText && bytes.length <= TABLE_LIMIT) {
                const text = textOf(bytes);
                const table = await laidOut(text);
                if (gone) return;
                if (table) {
                    body.replaceWith(table.element);
                    say(table.summary || linesOf(text));
                    return;
                }
            }
            const cut = bytes.length > TEXT_LIMIT;
            const start = cut ? bytes.subarray(0, TEXT_LIMIT) : bytes;
            if ((kind.unknown || kind.board) && !looksLikeText(start, cut)) {
                body.remove();
                box.append(el('p', 'cad-files-status', "This isn't text or a design, so there's nothing to show."));
                say('');
                return;
            }
            body.textContent = textOf(start, cut);
            say(cut ? `the first ${sizeText(TEXT_LIMIT)} of ${sizeText(bytes.length)}` : linesOf(body.textContent));
            // It is there as it is until it is laid out, and if that goes wrong.
            const shown = cut || kind.table ? null : await laidOut(body.textContent);
            if (!shown || gone) return;
            body.replaceWith(shown.element);
            if (shown.summary) say(shown.summary);
        }).catch(failed);
        return handle;
    }

    if (kind.media) {
        const body = el('div', kind.media.startsWith('video/') ? 'cad-file-media' : 'cad-file-media is-sound');
        box.append(body);
        plain();
        blobOf(entry).then((blob) => { if (!gone) stop = player(body, blob, { kind, name: entry.name, say }); }).catch(failed);
        return handle;
    }

    const body = el('div', 'cad-file-image');
    box.append(body);
    plain();
    // An SVG can carry scripts. In an <img> they don't run, but a blob: address
    // is this site's own, so opening the picture in a tab would run them here; a
    // data: address can't be opened as a page.
    const vector = kind.picture === 'image/svg+xml';
    body.classList.toggle('is-vector', vector);
    // What is see-through in these shows as squares, as drawing programs have it.
    body.classList.toggle('is-clear', vector || kind.picture === 'krita');
    pictureIn(entry, kind)
        .then(async ({ picture, alt = entry.name, note = '', sized = true }) => {
            if (gone) return;
            const image = el('img');
            if (vector) {
                const data = await dataAddress(picture);
                if (gone) return;
                image.src = data;
            } else {
                url = URL.createObjectURL(picture);
                image.src = url;
            }
            image.alt = alt;
            image.addEventListener('load', () => {
                const [wide, high] = [image.naturalWidth, image.naturalHeight];
                if (vector && wide && high) image.style.setProperty('--ratio', wide / high);
                if (!gone && sized) say([wide && high && `${wide} × ${high}`, note].filter(Boolean).join(' · '));
            }, { once: true });
            image.addEventListener('error', () => { if (!gone) say("Couldn't show this picture."); }, { once: true });
            body.append(image);
            say(note);
        })
        .catch(failed);
    return handle;
}

// The picture to show for an entry: { picture (a Blob), alt, note, sized }. The
// note goes in the line about it, with the picture's size if `sized`.
async function pictureIn(entry, { picture: from }) {
    if (from === 'saved') {
        const { picture } = await entry.open();
        if (!picture) throw new Error('it has no saved picture');
        return { picture, alt: `The picture SolidWorks saved with ${entry.name}`, note: "the drawing's saved picture", sized: false };
    }
    if (from === 'krita') {
        const { picture, small } = await kritaPicture(await entry.bytes());
        return { picture, note: small ? 'only a small preview was saved in this file' : '' };
    }
    const bytes = await entry.bytes();
    // An SVG that doesn't say its size has none to show.
    const sized = from !== 'image/svg+xml' || /<svg\b[^>]*\swidth\s*=/i.test(textOf(bytes.subarray(0, 65536), true));
    return { picture: new Blob([bytes], { type: from }), sized };
}

const dataAddress = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
});

// Saves the file being previewed, unpacked from its archive, so it can be
// opened in its own program.
function saveButton(entry, icons) {
    const save = el('button', 'cad-file-save');
    save.type = 'button';
    save.innerHTML = icons.files.download;
    const label = `Download ${entry.name}`;
    save.title = label;
    save.setAttribute('aria-label', label);
    save.addEventListener('click', async () => {
        save.disabled = true;
        save.title = label;
        try {
            // Saved as plain bytes, so a browser never opens it as a page.
            const url = URL.createObjectURL((await blobOf(entry)).slice(0, undefined, 'application/octet-stream'));
            const link = Object.assign(document.createElement('a'), { href: url, download: entry.name });
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
        } catch (error) {
            save.title = `Couldn't unpack ${entry.name}: ${error.message}`;
        } finally {
            save.disabled = false;
        }
    });
    return save;
}

// Folders first, then files, each by name with numbers in order.
const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

const partsOf = (entry) => entry.path.split('/').filter(Boolean);

// The entries by folder, from `skip` folders down. A zip that isn't opened yet is
// a folder with that `archive`.
function foldersOf(entries, skip = 0) {
    const root = { folders: new Map(), files: [] };
    for (const entry of entries) {
        let folder = root;
        for (const part of partsOf(entry).slice(skip, -1)) {
            if (!folder.folders.has(part)) folder.folders.set(part, { folders: new Map(), files: [] });
            folder = folder.folders.get(part);
        }
        if (isArchive(entry) && !folder.folders.has(entry.name)) folder.folders.set(entry.name, { folders: new Map(), files: [], archive: entry });
        else folder.files.push(entry);
    }
    return root;
}

// Another of the files by name, for an assembly's parts, as unc looks for them
// but in zips opened since too: in the asking file's own folder, or else the
// folder nearest to it.
function siblingOf(entry, entries) {
    return async (name) => {
        const wanted = name.toLowerCase();
        const own = entry.path.toLowerCase().split('/').slice(0, -1);
        const nearness = (other) => {
            const parts = other.path.toLowerCase().split('/').slice(0, -1);
            const differs = parts.findIndex((part, k) => part !== own[k]);
            const shared = differs < 0 ? parts.length : differs;
            return shared * 2 + (shared === own.length && parts.length === own.length ? 1 : 0);
        };
        const these = entries().filter((other) => !other.encrypted && other.bytes && other.path.split('/').pop().toLowerCase() === wanted);
        const found = these.reduce((best, other) => (!best || nearness(other) > nearness(best) ? other : best), null);
        return found ? (await found.bytes()).slice().buffer : null;
    };
}

/** Whether an entry is a kind of file there is a preview for. */
export const canPreview = (entry) => {
    const kind = kindOf(entry.name);
    return Boolean(kind) && !kind.cannot && !entry.encrypted;
};

/** Whether an entry is a zip that is still to be opened, which mountFiles lists as a closed folder. */
export const isArchive = (entry) => /\.zip$/i.test(entry.name) && entry.format?.tier === 'collection' && !entry.encrypted;

/** Whether an entry of any other kind is text, found out by unpacking it. */
export async function isText(entry) {
    if (entry.encrypted || !howShown(entry)?.unknown) return false;
    const bytes = await entry.bytes();
    return looksLikeText(bytes.subarray(0, TEXT_LIMIT), bytes.length > TEXT_LIMIT);
}

// What to show first: the suggested design, or the circuit board the files are for
// if there is none. A model kept in the board's own folder is most often the board
// itself or one of its parts, exported, so the board comes before it.
function firstFile(entries, suggested) {
    const board = boardOf(entries);
    if (!board || !suggested) return board ?? suggested;
    const exported = kindOf(suggested.name)?.app && suggested.format?.tier !== 'native';
    return exported && suggested.path.startsWith(board.path.slice(0, -board.name.length)) ? board : suggested;
}

// Lists a collection (what unc.open gives for an archive) in `host` with a
// preview under it, and shows the suggested file straight away. A zip among the
// files is a closed folder, which is opened (its entry's open()) when someone
// clicks it. `options` go to the viewer, but for `keyFiles: { notes }`, which puts
// a search box and tabs for the key files and all of them over the list, and
// looks through that many Markdown files for links to Onshape, and
// `onFiles({ count, summary })`, called when a zip's files have joined the list.
// Returns { count, summary, destroy() }, as they are now.
export function mountFiles(host, collection, options = {}) {
    let { entries } = collection;
    const suggested = firstFile(entries, collection.suggested);
    const icons = iconSet(options.icons);
    host.classList.add('cad-root');
    const box = el('div', 'cad-files');
    const pane = el('div', 'cad-files-pane');
    const status = el('p', 'cad-files-status');
    const list = el('ul', 'cad-files-tree');
    list.setAttribute('aria-label', 'Files');
    const preview = el('div', 'cad-files-preview');
    preview.hidden = true;
    pane.append(status, list);
    box.append(pane, preview);
    host.replaceChildren(box);

    const closing = new AbortController();
    let current = null;
    let picked = null;
    let sidebar = null;
    // Whether files have joined that unc doesn't know are beside the others.
    let joined = false;
    // Counts what was asked for, so that a zip that took a while doesn't take
    // the place of what was picked since.
    let asked = 0;
    const rows = new Map();
    // How to open each folder, by its path, and each zip that isn't open.
    const folders = new Map();
    const zips = new Map();
    // A row can be in a closed folder, or not in the page yet.
    function reveal(entry) {
        const parts = partsOf(entry).slice(0, -1);
        parts.forEach((part, k) => folders.get(parts.slice(0, k + 1).join('/'))());
    }
    // In a long list, down to a row. (Only the list: scrollIntoView would move
    // the page it is on too.)
    function scrollTo(row) {
        const { top, bottom } = row.getBoundingClientRect();
        const space = pane.getBoundingClientRect();
        if (bottom > space.bottom || top < space.top) pane.scrollTop += top - space.top - space.height / 3;
    }
    function show(entry) {
        asked++;
        reveal(entry);
        picked?.classList.remove('is-selected');
        picked?.removeAttribute('aria-current');
        picked = rows.get(entry);
        picked.classList.add('is-selected');
        picked.setAttribute('aria-current', 'true');
        sidebar?.select(entry);
        current?.destroy();
        preview.hidden = false;
        // (The list of shortcuts has the search too. Only its words: it is done here.)
        const listKeys = sidebar && { title: 'Files', keys: { '/': ['Search the files'] } };
        const more = joined && { open: (how) => entry.open({ sibling: siblingOf(entry, () => entries), ...how }) };
        current = previewEntry(preview, entry, { ...options, listKeys, ...more }, entries);
    }
    const canShow = (entry) => entry && !entry.encrypted && !isArchive(entry) && howShown(entry);

    // ---- zips ----

    // Puts a zip's files in its place. Gives the one to show first, or null.
    function join(archive, found) {
        const inside = found.entries.map((entry) => ({ ...entry, path: `${archive.path}/${entry.path}` }));
        entries = entries.flatMap((entry) => (entry === archive ? inside : [entry]));
        joined = true;
        zips.delete(archive);
        sidebar?.update(entries, inside);
        describe();
        options.onFiles?.(about());
        const first = firstFile(inside, inside[found.entries.indexOf(found.suggested)] ?? null);
        return { inside, first: canShow(first) ? first : null };
    }
    // Gives a function that opens a zip into `children`, once, and says what
    // became of it there. After a failure it can be tried again.
    function unpacker(archive, children, path) {
        let work = null;
        const unpack = async () => {
            const line = el('p', 'cad-files-status');
            const item = el('li', 'cad-files-opening');
            item.append(line);
            children.replaceChildren(item);
            const progress = progressLine(line);
            progress.work('Opening…');
            try {
                if (archive.size > ARCHIVE_LIMIT) throw new Error(`it's too big for a browser (${sizeText(archive.size)}), so unzip it on your computer first`);
                const found = await archive.open({ onProgress: progress.follow, signal: closing.signal });
                if (closing.signal.aborted) return null;
                if (!found.entries.length) {
                    progress.say('This zip is empty.');
                    return null;
                }
                const { inside, first } = join(archive, found);
                children.replaceChildren();
                render(foldersOf(inside, path.length), children, path, path.length);
                return first;
            } catch (error) {
                if (closing.signal.aborted) return null;
                work = null;
                progress.say(`Couldn't open this zip: ${error.message}.`);
                // It can still be unzipped on the computer.
                line.append(' ', saveButton(archive, icons));
                return null;
            }
        };
        return () => { work ??= unpack(); return work; };
    }
    // Opens a zip where it is in the list, from wherever it was picked, and
    // shows what it is for.
    async function openZip(archive) {
        const mine = ++asked;
        reveal(archive);
        if (!zips.has(archive)) return;
        const { details, head, open } = zips.get(archive);
        sidebar?.tree();
        details.open = true;
        scrollTo(head);
        head.focus({ preventScroll: true });
        const first = await open();
        if (first && mine === asked && !closing.signal.aborted) show(first);
    }
    const pick = (entry) => (isArchive(entry) ? openZip(entry) : show(entry));

    // ---- the tree ----

    // `top` is how deep the folder is that all this is in.
    function render(folder, into, path, top = 0) {
        for (const name of [...folder.folders.keys()].sort(byName)) {
            const { archive } = folder.folders.get(name);
            const item = el('li', 'cad-files-node');
            const details = el('details', 'cad-files-folder');
            // Open the first two levels; deeper folders wait for a click.
            details.open = !archive && path.length - top < 2;
            const head = el('summary', 'cad-files-row');
            head.innerHTML = archive || /\.zip$/i.test(name) ? icons.files.archive : icons.files.folder;
            head.append(el('span', 'cad-files-name', name));
            if (archive && archive.size !== null) head.append(el('span', 'cad-files-size', sizeText(archive.size)));
            const children = el('ul', 'cad-files-children');
            details.append(head, children);
            foldable(details);
            item.append(details);
            into.append(item);
            const here = [...path, name];
            if (archive) {
                const open = unpacker(archive, children, here);
                zips.set(archive, { details, head, open });
                folders.set(here.join('/'), () => { details.open = true; });
                details.addEventListener('toggle', async () => {
                    if (!details.open) return;
                    // With nothing on show yet, what the zip is for is worth showing.
                    const first = await open();
                    if (first && !current && !closing.signal.aborted) show(first);
                });
                continue;
            }
            const fill = () => { if (!children.firstChild) render(folder.folders.get(name), children, here, top); };
            folders.set(here.join('/'), () => { fill(); details.open = true; });
            if (details.open || entries.length <= MANY) fill();
            else {
                details.addEventListener('toggle', fill, { once: true });
                // (Pressed, it has to be in there before it slides open.)
                head.addEventListener('click', fill, { once: true, capture: true });
            }
        }
        for (const entry of folder.files.sort((a, b) => byName(a.name, b.name))) {
            const item = el('li', 'cad-files-node');
            const can = !entry.encrypted && howShown(entry);
            const row = el(can ? 'button' : 'div', 'cad-files-row cad-files-file');
            const own = kindOf(entry.name);
            row.innerHTML = own?.app || (own?.board && !own.text) ? icons.files.design : icons.files.file;
            row.append(el('span', 'cad-files-name', entry.name));
            if (can) {
                row.type = 'button';
                row.title = can.unknown ? `Open ${entry.name} as text` : `Preview ${entry.name}`;
                if (!can.unknown) row.append(el('span', 'cad-files-tag', can.label || entry.format.label));
                if (can.beta) row.append(betaTag('cad-files-tag is-beta'));
                row.addEventListener('click', () => show(entry));
                rows.set(entry, row);
            } else if (entry.encrypted) {
                row.append(el('span', 'cad-files-tag is-muted', 'encrypted'));
            }
            if (entry.size !== null) row.append(el('span', 'cad-files-size', sizeText(entry.size)));
            item.append(row);
            into.append(item);
        }
    }

    // ---- what there is ----

    function about() {
        const count = entries.filter(canPreview).length;
        const total = entries.reduce((sum, entry) => sum + entry.size, 0);
        return {
            count: entries.length,
            summary: [
                `${entries.length} file${entries.length === 1 ? '' : 's'}`,
                (total || !entries.some((entry) => entry.size === null)) && sizeText(total),
                count ? `${count} to preview` : !entries.some(isArchive) && 'nothing to preview',
            ].filter(Boolean).join(' · '),
        };
    }
    function describe() {
        const some = entries.some((entry) => canPreview(entry) || isArchive(entry));
        status.textContent = !entries.length ? 'The archive is empty.' : some ? '' : 'Nothing in here this preview can show.';
        status.hidden = !status.textContent;
    }

    render(foldersOf(entries), list, []);
    if (options.keyFiles) {
        const can = (entry) => isArchive(entry) || Boolean(howShown(entry));
        sidebar = filesSidebar(pane, list, { entries, suggested, icons, show: pick, can, isArchive, sizeText, notes: options.keyFiles.notes ?? 0 });
    }
    // A / goes to the search box while the pointer is over the list or the file, or the
    // keyboard is in it, as with the viewers' own keys.
    document.addEventListener('keydown', (event) => {
        if (!sidebar || !isSearching(event) || isTyping(event.target)) return;
        const isHere = options.fullPage === false || box.matches(':hover') || box.contains(document.activeElement);
        // (Nor behind a viewer that fills the page.)
        if (!isHere || box.querySelector('.is-fullpage')) return;
        event.preventDefault();
        event.stopPropagation();
        sidebar.search();
    }, { capture: true, signal: closing.signal });
    // A row that was clicked doesn't keep the arrows once the pointer is over the file,
    // where they turn the view. One that the keyboard went to does.
    let clicked = false;
    pane.addEventListener('pointerdown', () => { clicked = true; });
    pane.addEventListener('keydown', () => { clicked = false; });
    preview.addEventListener('pointerenter', () => {
        const at = document.activeElement;
        if (clicked && pane.contains(at) && !isTyping(at)) at.blur();
    });
    describe();
    // The assembly, or the one model, that the files are for.
    if (canShow(suggested)) {
        show(suggested);
        scrollTo(sidebar?.row ?? rows.get(suggested));
    } else if (entries.length === 1 && zips.has(entries[0])) {
        // A zip with nothing but another in it is a step on the way.
        openZip(entries[0]);
    }

    return {
        get count() { return about().count; },
        get summary() { return about().summary; },
        destroy() {
            closing.abort();
            current?.destroy();
            sidebar?.destroy();
            box.remove();
        },
    };
}
