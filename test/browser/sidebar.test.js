import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { chromium } from 'playwright';
import { createServer } from '../../server/server.js';
import { dxfCircle, stepBox, stlBox, zipOf } from '../files.js';

// The list of files in a real browser: its key files, search and links to
// Onshape. Pictures of it go in test-results/.

const PICTURES = 'test-results';
let browser;
let server;
let home;
before(async () => {
    await mkdir(PICTURES, { recursive: true });
    server = await createServer({ proxy: null });
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    home = `http://127.0.0.1:${server.address().port}/`;
    browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
});
after(async () => {
    await browser?.close();
    server?.closeAllConnections();
    server?.close();
});

const words = (text) => new TextEncoder().encode(text);
const DESIGN = 'https://cad.onshape.com/documents/0123456789abcdef01234567/w/aaaaaaaaaaaaaaaaaaaaaaaa/e/bbbbbbbbbbbbbbbbbbbbbbbb';
const README = `# Capacitor alarm\n\nBeeps when a capacitor is still charged.\n\nThe case is [here](${DESIGN}), and ![](x.png) [not here](https://cad.onshape.com.example.com/documents/0123456789abcdef01234567).\n`;
// A made-up project of every kind of key file.
const PROJECT = {
    'README.md': words(README), 'cad/README.md': words('# The case\n\nPrint it flat.\n'), 'LICENSE': words('Do what you like.'),
    'cad/case.step': stepBox([60, 40, 20]), 'cad/lid.stl': stlBox([60, 40, 2]), 'cad/feet.stl': stlBox([8, 8, 4]),
    'pcb/capacitor-alarm-with-buzzer.kicad_pro': words('{}'), 'pcb/capacitor-alarm-with-buzzer.kicad_sch': words('(kicad_sch)'), 'pcb/capacitor-alarm-with-buzzer.kicad_pcb': words('(kicad_pcb)'),
    ...Object.fromEntries(['F_Cu.gtl', 'B_Cu.gbl', 'F_Mask.gts', 'B_Mask.gbs', 'Edge_Cuts.gm1', 'PTH.drl'].map((name) => [`production/gerber_drl/alarm-${name}`, words('G04 made up*\nM02*\n')])),
    'production/bom_general.csv': words('Part,Count\nBuzzer,1\n'), 'docs/front plate.dxf': dxfCircle(5),
    'firmware/platformio.ini': words('[env]\n'), 'firmware/src/main.cpp': words('int main() {}\n'), 'firmware/src/beep.cpp': words('// beep\n'), 'firmware/src/beep.h': words('// beep\n'),
};
const zip = (files) => ({ name: 'capacitor-alarm.zip', mimeType: 'application/zip', buffer: Buffer.from(zipOf(files)) });

async function visit(options = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 960 }, ...options });
    const page = await context.newPage();
    page.away = [];
    page.wrong = [];
    page.on('request', (request) => { if (/^https?:/.test(request.url()) && !request.url().startsWith(home)) page.away.push(request.url()); });
    page.on('pageerror', (error) => page.wrong.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') page.wrong.push(message.text()); });
    await page.goto(home);
    return page;
}
const open = async (page, files) => {
    await page.setInputFiles('#files', zip(files));
    await page.locator('.cad-files').waitFor();
};
const picture = (page, name) => page.screenshot({ path: `${PICTURES}/${name}.png` });
const drawn = (page) => page.locator('.cad-stage > canvas').waitFor({ timeout: 60_000 });
const inView = (page) => page.locator('.cad-files-body').evaluate((body) => [...body.querySelectorAll('h3, .cad-files-row .cad-files-name, .cad-files-more')]
    .filter((node) => node.getClientRects().length).map((node) => node.textContent));

describe('the list of files', () => {
    test('key files in groups, light, dark and on a phone', async () => {
        for (const [name, options] of [['light', {}], ['dark', { colorScheme: 'dark' }], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
            const page = await visit(options);
            await open(page, PROJECT);
            await drawn(page);
            await page.locator('.cad-files-link').waitFor();
            assert.deepEqual(await inView(page), ['Readme', 'README.md', 'Show 1 more', '3D', 'case.step', 'here', 'Show 2 more',
                'PCB', 'capacitor-alarm-with-buzzer.kicad_pro', 'capacitor-alarm-with-buzzer.kicad_sch', 'capacitor-alarm-with-buzzer.kicad_pcb',
                'Gerbers', 'production/gerber_drl · 6 files', 'Parts list', 'bom_general.csv', 'Drawings and documents', 'front plate.dxf',
                'Firmware', 'main.cpp', 'platformio.ini', 'Show 2 more']);
            assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').textContent(), 'case.step');
            await page.waitForTimeout(500);
            await picture(page, `key-files-${name}`);
            const fits = await page.locator('.cad-files-pane').evaluate((pane) => pane.scrollWidth <= pane.clientWidth);
            assert.ok(fits, `the list scrolls sideways (${name})`);
            assert.deepEqual(page.away, []);
            assert.deepEqual(page.wrong, []);
            await page.context().close();
        }
    });

    test('a long name keeps its ending in sight, in the narrowest list', async () => {
        const page = await visit();
        await open(page, PROJECT);
        await drawn(page);
        await page.locator('.files-edge').focus();
        for (let k = 0; k < 20; k++) await page.keyboard.press('ArrowLeft');
        const row = page.locator('.cad-files-row', { hasText: '.kicad_sch' });
        const [ending, size, stem] = await Promise.all(['.cad-files-ending', '.cad-files-size', '.cad-files-stem'].map((part) => row.locator(part).boundingBox()));
        const pane = await page.locator('.cad-files-pane').boundingBox();
        assert.ok(ending.x + ending.width <= size.x + 1, 'the ending runs under the size');
        assert.ok(size.x + size.width <= pane.x + pane.width, 'the size is cut off');
        assert.ok(await row.locator('.cad-files-stem').evaluate((node) => node.scrollWidth > node.clientWidth), `the name was not cut (${stem.width})`);
        await picture(page, 'key-files-narrow');
        await page.context().close();
    });

    test('more of a group shows, a folder of Gerbers is one row, and All files has the tree', async () => {
        const page = await visit();
        await open(page, PROJECT);
        await drawn(page);
        const more = page.getByRole('button', { name: 'Show 2 more, 3D' });
        await more.click();
        assert.deepEqual((await inView(page)).slice(3, 9), ['3D', 'case.step', 'feet.stl', 'lid.stl', 'here', 'Show fewer']);
        await page.getByRole('button', { name: 'Show fewer, 3D' }).click();
        await more.waitFor();

        await page.locator('.cad-files-row', { hasText: 'gerber_drl' }).click();
        await page.locator('.cad-file-name', { hasText: 'alarm-F_Cu.gtl' }).waitFor();
        assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').textContent(), 'production/gerber_drl · 6 files');

        await page.getByRole('tab', { name: 'All files' }).click();
        await page.locator('summary', { hasText: 'firmware' }).waitFor();
        assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').textContent(), 'alarm-F_Cu.gtl');
        assert.equal(await page.locator('.cad-files-body a.cad-files-link').count(), 1);
        await picture(page, 'all-files');
        // The arrow keys switch between the tabs too.
        await page.getByRole('tab', { name: 'All files' }).press('ArrowLeft');
        await page.locator('.cad-files-title', { hasText: 'Readme' }).waitFor();
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });

    test('the link to Onshape opens in a new tab, and says nothing of this page', async () => {
        const page = await visit();
        await page.context().route('https://cad.onshape.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Onshape</title>' }));
        await open(page, PROJECT);
        const link = page.locator('.cad-files-link');
        await link.waitFor();
        assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
        const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
        await tab.waitForLoadState();
        assert.equal(tab.url(), DESIGN);
        assert.equal(await tab.evaluate(() => document.referrer), '');
        assert.equal(await page.locator('.cad-files').isVisible(), true);
        await page.context().close();
    });

    test('/ goes to the search box, and is in the list of shortcuts', async () => {
        const page = await visit();
        await open(page, PROJECT);
        await drawn(page);
        await page.locator('.cad-stage > canvas').hover();
        await page.keyboard.press('Shift+?');
        await page.locator('.cad-shortcuts').getByText('Search the files').waitFor();
        await page.keyboard.press('/');
        const box = page.getByRole('searchbox', { name: 'Search 21 files' });
        assert.ok(await box.evaluate((node) => node === document.activeElement));
        await page.locator('.cad-shortcuts').waitFor({ state: 'hidden' });
        assert.equal(await box.inputValue(), '');
        // In the box it is a letter like any other.
        await page.keyboard.type('cad/lid');
        assert.equal(await box.inputValue(), 'cad/lid');
        // A file with no keys of its own has the list for that, and the button stays.
        await box.fill('main.cpp');
        await box.press('Enter');
        await page.locator('.cad-file-text').waitFor();
        await page.locator('.bar #shortcuts').click();
        await page.locator('.cad-shortcuts').getByText('Search the files').waitFor();
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });
    test('searching looks through all files, from either tab', async () => {
        const page = await visit();
        await open(page, PROJECT);
        await drawn(page);
        const box = page.getByRole('searchbox', { name: 'Search 21 files' });
        const said = page.locator('.cad-files-pane [role=status]');
        for (const tab of ['Key files', 'All files']) {
            await page.getByRole('tab', { name: tab }).click();
            await box.fill('');
            // Typed, since the viewer has keys of its own.
            await box.pressSequentially('FIRM beep');
            assert.deepEqual(await inView(page), ['beep.cpp', 'beep.h']);
            assert.equal(await said.textContent(), '2 files');
            assert.equal(await page.getByRole('tab').count(), 0);
            await page.keyboard.press('Escape');
            assert.equal(await page.getByRole('tab', { selected: true }).textContent(), tab);
        }
        await box.fill('license');
        await picture(page, 'search');
        await box.press('Enter');
        await page.locator('.cad-file-text', { hasText: 'Do what you like.' }).waitFor();
        assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').textContent(), 'LICENSE');
        // It isn't a key file, so the tree has it once the search is cleared.
        await box.fill('');
        assert.equal(await page.getByRole('tab', { selected: true }).textContent(), 'All files');
        assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').textContent(), 'LICENSE');
        await box.fill('nothing like it');
        assert.equal(await said.textContent(), 'No files match.');
        await box.fill('readme');
        await box.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await page.locator('.markdown h1', { hasText: 'The case' }).waitFor();
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowUp');
        assert.equal(await box.evaluate((node) => node === document.activeElement), true);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });

    test('a few files start as they are, and one has no list', async () => {
        const page = await visit();
        await open(page, { 'case.step': stepBox([60, 40, 20]), 'README.md': words(README), 'notes.txt': words('hi') });
        await page.locator('.cad-files-link').waitFor();
        assert.equal(await page.getByRole('tab', { selected: true }).textContent(), 'All files');
        assert.deepEqual(await inView(page), ['capacitor-alarm.zip', 'case.step', 'notes.txt', 'README.md', 'Linked designs', 'here']);
        await page.waitForTimeout(500);
        await picture(page, 'few-files');
        await page.reload();
        await page.setInputFiles('#files', { name: 'README.md', mimeType: 'text/markdown', buffer: Buffer.from(README) });
        await page.locator('.markdown').waitFor();
        assert.equal(await page.locator('.cad-files-pane').count(), 0);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });

    test('a repo of many notes has only some of them looked through', async () => {
        const page = await visit();
        const headers = { 'Access-Control-Allow-Origin': '*' };
        const paths = ['README.md', ...Array.from({ length: 60 }, (_, k) => `docs/${k}.md`)];
        await page.route('https://api.github.com/**', (route) => route.fulfill({ headers, json: { truncated: false, tree: paths.map((path) => ({ path, type: 'blob', mode: '100644', size: 200 })) } }));
        await page.route('https://raw.githubusercontent.com/**', (route) => route.fulfill({ headers, body: README }));
        await page.fill('#link', 'https://github.com/o/r');
        await page.getByRole('button', { name: 'Open', exact: true }).click();
        await page.locator('.markdown').waitFor();
        await page.locator('.cad-files-link').waitFor();
        await page.waitForTimeout(1500);
        const read = page.away.filter((url) => url.startsWith('https://raw.'));
        assert.equal(read.length, 30);
        assert.equal(new Set(read).size, 30, 'one was downloaded twice');
        assert.equal(await page.locator('.cad-files-link').count(), 1);
        await page.context().close();
    });
});
