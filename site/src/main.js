import './style.css';
import { createUnc } from '@arcaege/unc';
import { resizable } from './file-list.js';
import { renderText } from './text.js';
import { boardOf, canPreview, isArchive, isText, kindOf, mountFiles, previewEntry, progressLine, showText } from '@arcaege/caca';
import { fetchLink } from './fetch-link.js';
import { fetchRepo } from './fetch-repo.js';
import { filesPlugin, fromDrop, fromPicker } from './files-plugin.js';
import { CREDIT, kicadModel } from './kicad-library.js';
import { repoLink } from './repos.js';
import './theme-choice.js';

const at = (id) => document.getElementById(id);
const start = at('start');
const view = at('view');
const statusRow = at('status');
const statusLink = at('status-link');
// How many Markdown files to look through for links to Onshape: a repo's are
// each a download.
const NOTES = 500;
const REPO_NOTES = 30;
const progress = progressLine(at('status-text'));

const unc = createUnc({ plugins: [filesPlugin], occtBase: new URL('occt/', document.baseURI).href, remember: true });

// How a circuit board's parts get their 3D models.
const partModels = { open: (bytes, name, options) => unc.open(bytes, { ...options, name }), library: kicadModel, credit: CREDIT };

let shown = null;
let opening = null;

// ---- what the start page says ----

function say(text, { error = false, link = null, busy = false } = {}) {
    statusRow.hidden = !text;
    statusRow.classList.toggle('is-error', error);
    if (busy) progress.work(text); else progress.say(text);
    statusLink.hidden = !link;
    if (link) statusLink.href = link;
    at('cancel').hidden = !busy;
}

function showStart() {
    opening?.abort();
    opening = null;
    shown?.destroy();
    shown = null;
    view.hidden = true;
    start.hidden = false;
    for (const id of ['file', 'beta', 'summary', 'another']) at(id).hidden = true;
    document.title = 'caca';
    say('');
}

function bar(name, summary, { beta = false } = {}) {
    at('beta').hidden = !beta;
    at('file').textContent = name;
    at('file').title = name;
    at('summary').textContent = summary;
    at('file').hidden = false;
    at('summary').hidden = !summary;
    at('another').hidden = false;
    document.title = `${name} - caca`;
}

// The files as they were given are read or downloaded, not unpacked, so that
// step goes unsaid, and a download is told who is waiting for it.
function readPlainly(entry) {
    const { open, bytes } = entry;
    entry.open = (options = {}) => {
        const onProgress = (event) => { if (event.stage !== 'unpacking' || event.name !== entry.name) options.onProgress?.(event); };
        entry.bytes = () => bytes({ onProgress, signal: options.signal });
        return open({ ...options, onProgress }).finally(() => { entry.bytes = bytes; });
    };
}

// ---- opening ----

// Runs `work(signal)` as the one opening under way, and says what went wrong
// on the start page.
async function begin(work) {
    showStart();
    const mine = new AbortController();
    opening = mine;
    try {
        await work(mine.signal);
    } catch (error) {
        if (mine.signal.aborted) return;
        console.error(error);
        say(/[.!?]$/.test(error.message) ? error.message : `Couldn't open that: ${error.message}.`, { error: true, link: error.link });
    } finally {
        if (opening === mine) opening = null;
    }
}

// Whether any of some files of no known kind is text. The smallest are looked at
// first, and not all of a great many.
async function anyText(entries) {
    for (const entry of [...entries].sort((a, b) => a.size - b.size).slice(0, 50)) {
        if (await isText(entry).catch(() => false)) return true;
    }
    return false;
}

// What to show of a repo straight away: the design it is for, or with none its
// circuit board, or its readme. One with several assemblies, or an assembly beside
// another program's designs, is a library, and isn't for any of them.
function firstOf({ entries, suggested }) {
    const rival = ({ format }) => format && (format.tier === suggested.format.tier || (format.tier === 'native' && format.id !== suggested.format.id));
    const alone = suggested && !entries.some((entry) => entry !== suggested && rival(entry));
    const board = suggested ? null : boardOf(entries);
    return alone ? suggested : board ?? entries.find((entry) => /^readme(\.(md|markdown|txt))?$/i.test(entry.path)) ?? null;
}

// `repo` is what fetchRepo says of the files, for a repo's.
async function show(files, signal, repo = null) {
    if (!files.length) throw new Error('There are no files in there.');
    say('Reading…', { busy: true });
    const found = await unc.open({ kind: 'files', files }, { signal, onProgress: (event) => { if (event.stage === 'downloading') progress.follow(event); } });
    const { entries } = found;
    if (!entries.length) throw new Error('That zip is empty.');
    if (entries.every((entry) => entry.encrypted)) throw new Error('Those files are encrypted. Unzip them with their password, then drop the folder here.');
    // (Looking through a repo's would download them.)
    if ((!repo || entries.length === 1) && !entries.some((entry) => canPreview(entry) || isArchive(entry)) && !(await anyText(entries))) {
        throw new Error(entries.length === 1 ? kindOf(entries[0].name)?.cannot ?? `caca can't preview ${entries[0].name}.` : "There's nothing in there caca can preview.");
    }
    const given = new Set(files.map((file) => file.path));
    entries.filter((entry) => given.has(entry.path)).forEach(readPlainly);
    say('');
    start.hidden = true;
    view.hidden = false;
    // Already the whole page, so no full-page button, and the one for the
    // shortcuts is in the bar.
    const options = { fullPage: false, shortcutsButton: at('shortcuts'), starting: 'Opening…', renderText, partModels };
    const one = entries.length === 1 && !isArchive(entries[0]) ? entries[0] : null;
    view.classList.toggle('is-one', Boolean(one));
    if (one) {
        bar(one.name, '');
        shown = previewEntry(view, one, { ...options, onSummary: (text, about) => bar(one.name, text, about) });
        return;
    }
    // Everything dropped together shares a folder or an archive's name.
    const top = entries[0].path.split('/')[0];
    const together = entries.every((entry) => entry.path.startsWith(`${top}/`)) || entries.length === 1;
    const about = ({ count, summary }) => bar(repo?.title ?? (together ? top : `${count} files`), [summary, repo?.note].filter(Boolean).join(' · '));
    const list = mountFiles(view, repo ? { ...found, suggested: firstOf(found) } : found, { ...options, keyFiles: { notes: repo ? REPO_NOTES : NOTES }, onFiles: about });
    resizable(view.querySelector('.cad-files'));
    shown = list;
    about(list);
}

const openFiles = (files, { remember = true } = {}) => {
    if (remember && location.hash) history.pushState(null, '', location.pathname + location.search);
    return begin(async (signal) => show(await files, signal));
};

// What a link is for: a file, or a repo's files. An address that only might be a
// repo's is tried as a file's first.
async function fetchAny(text, options) {
    const repo = repoLink(text);
    if (repo?.sure) return fetchRepo(repo, options);
    try {
        const { name, bytes } = await fetchLink(text, options);
        return { files: [{ path: name, size: bytes.length, bytes: async () => bytes }] };
    } catch (error) {
        if (!repo || options.signal.aborted) throw error;
        return fetchRepo(repo, options).catch((reason) => { throw options.signal.aborted ? reason : error; });
    }
}

// A link is kept in the address after the #, which no server is sent, so that
// it can be shared.
function openLink(text, { remember = true } = {}) {
    if (!text.trim()) { at('link').focus(); return; }
    if (remember) history.pushState(null, '', `#url=${encodeURIComponent(text.trim())}`);
    begin(async (signal) => {
        at('link').value = text.trim();
        const busy = (words) => { if (!signal.aborted) say(words, { busy: true }); };
        busy(repoLink(text)?.sure ? 'Listing the files…' : 'Downloading…');
        const found = await fetchAny(text, {
            signal,
            onProgress: (event) => { if (!signal.aborted) progress.follow(event); },
            onCount: (count) => busy(`Listing the files (${count.toLocaleString()} so far)…`),
        });
        await show(found.files, signal, found.title ? found : null);
    });
}

function fromAddress() {
    const link = new URLSearchParams(location.hash.slice(1)).get('url');
    if (link) openLink(link, { remember: false }); else showStart();
}
addEventListener('popstate', fromAddress);

// ---- the ways in ----

for (const [button, input] of [['pick', 'files'], ['pick-folder', 'folder']]) {
    at(button).addEventListener('click', () => at(input).click());
    at(input).addEventListener('change', () => {
        const files = fromPicker(at(input).files);
        at(input).value = '';
        if (files.length) openFiles(files);
    });
}
at('link-form').addEventListener('submit', (event) => {
    event.preventDefault();
    openLink(at('link').value);
});
at('cancel').addEventListener('click', () => { history.replaceState(null, '', location.pathname + location.search); showStart(); });
at('another').addEventListener('click', () => {
    if (location.hash) history.pushState(null, '', location.pathname + location.search);
    showStart();
    at('pick').focus();
});

const holdsFiles = (event) => [...(event.dataTransfer?.types || [])].some((type) => type === 'Files' || type === 'text/uri-list');
let depth = 0;
const dragging = (on) => {
    document.body.classList.toggle('is-dragging', on);
    at('over').hidden = !on || !start.hidden;
    if (!on) depth = 0;
};
addEventListener('dragenter', (event) => { if (holdsFiles(event)) { depth++; dragging(true); } });
addEventListener('dragleave', (event) => { if (holdsFiles(event) && --depth <= 0) dragging(false); });
addEventListener('dragover', (event) => {
    if (!holdsFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
});
addEventListener('drop', (event) => {
    if (!holdsFiles(event)) return;
    event.preventDefault();
    dragging(false);
    if (event.dataTransfer.types.includes('Files')) openFiles(fromDrop(event.dataTransfer));
    else openLink(event.dataTransfer.getData('text/uri-list').split('\n').find((line) => line && !line.startsWith('#')) || '');
});
addEventListener('paste', (event) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    const { files } = event.clipboardData;
    const text = event.clipboardData.getData('text/plain').trim();
    if (files.length) openFiles(fromPicker(files));
    else if (/^https?:\/\/\S+$/i.test(text) || (/^\S+$/.test(text) && repoLink(text)?.sure)) openLink(text);
});

fromAddress();
