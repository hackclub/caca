import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { chromium } from 'playwright';
import { createServer } from '../../server/server.js';
import { deepSchematic, gerbers, ibomPage, kicadProject, modelOf, oldSchematic, vrmlBox, withModels } from '../boards.js';
import { stepBox, zipOf } from '../files.js';

// Circuit boards in a real browser: KiCad projects, Gerbers and interactive BOMs,
// all made up by ../boards.js. Pictures of them go in test-results/.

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

const file = (name, text) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
const zip = (name, files) => file(name, zipOf(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, typeof text === 'string' ? new TextEncoder().encode(text) : text]))));
const picture = (page, name) => page.screenshot({ path: `${PICTURES}/${name}.png` });
const summary = (page) => page.locator('.cad-file-summary').textContent();
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
// (One that is fading out is closed already.)
const panel = (page) => page.locator('[role="dialog"][aria-label="Selected"]:not([hidden])').filter({ visible: true });

// Until the view that shows has been drawn, and its picture has settled.
async function drawn(page) {
    await page.locator('.cad-board-pane:not([hidden]) canvas').waitFor({ timeout: 60_000 });
    await page.locator('.cad-board .cad-status').waitFor({ state: 'hidden' });
    await page.waitForTimeout(700);
}
async function visit(files, options = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
    const page = await context.newPage();
    page.away = [];
    page.wrong = [];
    page.on('request', (request) => { if (/^https?:/.test(request.url()) && !request.url().startsWith(home)) page.away.push(request.url()); });
    page.on('pageerror', (error) => page.wrong.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') page.wrong.push(message.text()); });
    await page.goto(home);
    await page.setInputFiles('#files', files);
    await drawn(page);
    return page;
}
async function done(page) {
    assert.deepEqual(page.away, []);
    assert.deepEqual(page.wrong, []);
    await page.context().close();
}
// How many colours the canvas that shows has, sampled: an empty one has one.
const coloursIn = (page) => page.locator('.cad-board-pane:not([hidden]) canvas').evaluate((canvas) => {
    const small = Object.assign(document.createElement('canvas'), { width: 300, height: 200 }).getContext('2d');
    small.drawImage(canvas, 0, 0, 300, 200);
    return new Set(new Uint32Array(small.getImageData(0, 0, 300, 200).data.buffer)).size;
});

describe('circuit boards', () => {
    test('a KiCad project: its board, a net, 3D and schematic', async () => {
        for (const colorScheme of ['light', 'dark']) {
            const page = await visit(zip('blinky.zip', kicadProject()), { colorScheme });
            assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').first().textContent(), 'blinky.kicad_pcb');
            assert.match(await summary(page), /2 copper layers · 20 parts · 50 × 30 mm/);
            assert.ok(await coloursIn(page) > 20);
            await picture(page, `board-${colorScheme}`);
            await page.getByRole('tab', { name: 'Nets' }).click();
            await page.locator('.cad-board-row', { hasText: 'BTN' }).click();
            assert.match(await panel(page).textContent(), /J2.*SW1.*U1/s);
            await picture(page, `board-net-${colorScheme}`);
            await press(page, 'Schematic');
            await drawn(page);
            assert.ok(await coloursIn(page) > 10);
            await picture(page, `schematic-${colorScheme}`);
            await press(page, '3D');
            await drawn(page);
            await page.waitForTimeout(800);
            await picture(page, `board-3d-${colorScheme}`);
            await done(page);
        }
    });

    test('a deep schematic: its sheets fold, and its list is dragged wider', async () => {
        const page = await visit(zip('mixer.zip', deepSchematic()));
        const list = page.locator('.cad-board-pane:not([hidden]) .cad-board-side');
        const sheet = (name) => list.getByRole('button', { name, exact: true });
        const width = async () => Math.round((await list.boundingBox()).width);
        await picture(page, 'sheets');
        await press(page, 'Collapse Power');
        assert.equal(await sheet('Digital').isVisible(), false);
        assert.ok(await sheet('Output 3').isVisible());
        await picture(page, 'sheets-folded');
        // By the keyboard, and then a sheet inside is opened some other way.
        await list.getByRole('button', { name: 'Expand Power' }).press('Enter');
        await sheet('Digital').click();
        await press(page, 'Collapse Power');
        await press(page, 'Sheet above');
        assert.equal(await sheet('Regulators').getAttribute('aria-current'), 'true');
        assert.ok(await sheet('Regulators').isVisible());

        const before = await width();
        const edge = page.getByRole('separator', { name: 'Width of the lists' });
        const { x, y, width: across, height } = await edge.boundingBox();
        const [from, middle] = [x + across / 2, y + height / 2];
        await page.mouse.move(from, middle);
        await page.mouse.down();
        await page.mouse.move(from + 60, middle);
        await page.mouse.move(from + 120, middle);
        await page.mouse.up();
        assert.equal(await width(), before + 120);
        const [side, tools] = [await list.boundingBox(), await page.locator('.cad-tools').boundingBox()];
        assert.ok(tools.x >= side.x + side.width);
        await picture(page, 'sheets-wide');
        await page.reload();
        await page.setInputFiles('#files', zip('mixer.zip', deepSchematic()));
        await drawn(page);
        assert.equal(await width(), before + 120);
        await edge.dblclick();
        assert.equal(await width(), before);
        await done(page);
    });

    test("a board's 3D models take their boxes' place, and KiCad's own are asked for by name", async () => {
        const project = withModels(kicadProject(), {
            'Resistor_SMD:R_0603_1608Metric': modelOf('${KIPRJMOD}/3d/r.step'),
            'Package_SO:SOIC-8_3.9x4.9mm_P1.27mm': modelOf('${KIPRJMOD}/3d/u.wrl'),
            'LED_SMD:LED_0805_2012Metric': modelOf('${KICAD9_3DMODEL_DIR}/LED_SMD.3dshapes/LED_0805_2012Metric.step'),
            'Capacitor_SMD:C_0603_1608Metric': modelOf('${KIPRJMOD}/3d/secret.step'),
        });
        const page = await visit(zip('blinky.zip', { ...project, '3d/r.step': stepBox([1.6, 0.8, 0.5]), '3d/u.wrl': vrmlBox([1, 1, 0.6], [1, 0, 0]) }));
        const asked = [];
        await page.route('https://gitlab.com/**', (route) => {
            asked.push(decodeURIComponent(route.request().url()));
            return route.fulfill({ body: Buffer.from(stepBox([2, 1.2, 0.8])), headers: { 'Access-Control-Allow-Origin': '*' } });
        });
        await press(page, '3D');
        await drawn(page);
        await page.getByText(/shown as .*box.* found\. KiCad's own models come from/).waitFor({ timeout: 60_000 });
        assert.equal(asked.length, 1);
        assert.match(asked[0], /LED_SMD\.3dshapes\/LED_0805_2012Metric\.step/);
        await picture(page, 'board-3d-models');
        page.away = page.away.filter((url) => !url.startsWith('https://gitlab.com/'));
        await done(page);
    });

    test('a board shows all its layers as KiCad does, and the filter says what a click picks', async () => {
        const page = await visit(zip('blinky.zip', kicadProject()));
        const bulbs = page.locator('.cad-board-layer .cad-bulb');
        assert.ok(await bulbs.count() > 4);
        assert.equal(await bulbs.count(), await page.locator('.cad-board-layer .cad-bulb[aria-pressed="true"]').count());
        const active = () => page.locator('.cad-board-layer.is-selected').textContent();
        assert.equal(await active(), 'Top copper');
        await press(page, 'Bottom');
        assert.equal(await active(), 'Bottom copper');
        await press(page, 'Top');
        await page.getByRole('button', { name: 'Bottom silkscreen', exact: true }).click();
        assert.equal(await active(), 'Bottom silkscreen');
        await press(page, 'Dim');
        await picture(page, 'board-dimmed');
        await press(page, 'Normal');
        await press(page, 'Top');

        const zones = page.getByRole('slider', { name: 'Zones' });
        assert.equal(await zones.inputValue(), '60');
        await zones.fill('20');
        await picture(page, 'board-faint-zones');

        const box = (name) => page.getByRole('checkbox', { name, exact: true });
        assert.ok(await box('All items').isChecked());
        await page.locator('.cad-board-check', { hasText: 'Vias' }).click({ button: 'right' });
        assert.ok(await box('Vias').isChecked());
        assert.ok(!await box('Footprints').isChecked() && !await box('All items').isChecked());
        // A part is there, and the filter keeps it out.
        const canvas = await page.locator('.cad-board-canvas').boundingBox();
        await page.mouse.click(canvas.x + canvas.width * 0.62, canvas.y + canvas.height * 0.55);
        assert.equal(await panel(page).count(), 0);
        await page.locator('.cad-board-check.is-flashing').first().waitFor();
        await box('All items').check();
        assert.ok(await box('Footprints').isChecked());
        await picture(page, 'board-filter');
        await done(page);
    });

    test("KiCad's grid and keys, and the right button moves the view", async () => {
        const page = await visit(zip('blinky.zip', kicadProject()));
        const canvas = page.locator('.cad-board-pane:not([hidden]) canvas').first();
        const look = () => canvas.evaluate((node) => node.toDataURL());
        const { x, y, width, height } = await canvas.boundingBox();
        const middle = [x + width * 0.6, y + height / 2];
        await page.mouse.move(...middle);
        const active = () => page.locator('.cad-board-layer.is-selected').textContent();
        const inactive = () => page.getByRole('group', { name: 'Inactive layers' }).locator('[aria-pressed="true"]').getAttribute('aria-label');
        for (const [key, layer] of [['PageDown', 'Bottom copper'], ['PageUp', 'Top copper'], ['v', 'Bottom copper'], ['v', 'Top copper'], ['+', 'Bottom copper'], ['-', 'Top copper']]) {
            await page.keyboard.press(key);
            assert.equal(await active(), layer, key);
        }
        for (const way of ['Dim', 'Hide', 'Normal']) {
            await page.keyboard.press('h');
            assert.equal(await inactive(), way);
        }
        const size = page.getByRole('combobox', { name: 'Grid' });
        const chosen = () => size.evaluate((node) => node.selectedOptions[0].textContent);
        assert.equal(await chosen(), '0.5 mm');
        await page.keyboard.press('n');
        assert.equal(await chosen(), '0.25 mm');
        await page.keyboard.press('Shift+N');
        // What was chosen by hand doesn't keep the keys.
        await size.selectOption('1 mm');
        await page.mouse.move(...middle);
        await page.waitForTimeout(300);

        const dotted = await look();
        await press(page, 'Grid');
        await page.waitForTimeout(300);
        assert.notEqual(await look(), dotted);
        await press(page, 'Grid');
        await page.mouse.move(...middle);
        await page.waitForTimeout(300);
        assert.equal(await look(), dotted);

        await page.mouse.down({ button: 'right' });
        await page.mouse.move(middle[0] + 90, middle[1] + 40, { steps: 4 });
        await page.mouse.up({ button: 'right' });
        await page.waitForTimeout(400);
        assert.notEqual(await look(), dotted);
        assert.equal(await panel(page).count(), 0);
        await page.keyboard.press('Home');
        await page.waitForTimeout(600);
        assert.equal(await look(), dotted);
        for (let k = 0; k < 4; k++) await page.keyboard.press('F2');
        await page.waitForTimeout(400);
        await picture(page, 'board-page');

        await page.keyboard.press('Alt+3');
        await drawn(page);
        await page.getByRole('img', { name: 'The board in 3D' }).waitFor();
        await page.keyboard.press('Alt+3');
        assert.ok(await canvas.isVisible());

        await press(page, 'Schematic');
        await drawn(page);
        await page.mouse.move(...middle);
        const sheet = () => page.locator('.cad-board-pane:not([hidden]) [aria-current="true"]').textContent();
        const first = await sheet();
        await page.keyboard.press('PageDown');
        assert.notEqual(await sheet(), first);
        await page.keyboard.press('Alt+ArrowUp');
        assert.equal(await sheet(), first);
        await picture(page, 'schematic-grid');
        await done(page);
    });

    test('Gerbers in a zip stack up, and copper says what it joins', async () => {
        const page = await visit(zip('gerbers.zip', gerbers()));
        assert.equal(await page.locator('.cad-board-layer').count(), 8);
        const swatches = await page.locator('.cad-board-layer .cad-swatch').evaluateAll((all) => all.map((one) => getComputedStyle(one).backgroundColor));
        assert.equal(new Set(swatches).size, 8);
        assert.ok(!swatches.includes('rgba(0, 0, 0, 0)'));
        await picture(page, 'gerbers');
        await press(page, 'Bottom');
        const box = await page.locator('.cad-board-canvas').boundingBox();
        await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.55);
        await page.getByText(/other shapes? on/).waitFor({ timeout: 20_000 });
        await picture(page, 'gerbers-joined');
        await page.keyboard.press('Escape');
        assert.equal(await panel(page).count(), 0);
        await done(page);
    });

    test('one Gerber by itself, and an old schematic', async () => {
        const [path, text] = Object.entries(gerbers()).find(([name]) => /F_Cu/.test(name));
        const one = await visit(file(path.split('/').pop(), text));
        assert.equal(await one.locator('.cad-board-layer').count(), 1);
        await done(one);
        const old = await visit(zip('old.zip', oldSchematic()));
        await picture(old, 'schematic-old');
        await done(old);
    });

    test('an interactive BOM is read and not run', async () => {
        const page = await visit(file('ibom.html', ibomPage()));
        assert.equal(await page.evaluate(() => window.ibomRan), undefined);
        assert.equal(page.frames().length, 1);
        assert.equal(await page.locator('.cad-bom-table tbody tr').count(), 10);
        await page.locator('.cad-bom-table tbody tr', { hasText: 'D1' }).click();
        await page.waitForTimeout(300);
        await picture(page, 'ibom');
        // And the other way: a part on the board finds its line.
        await page.getByRole('tab', { name: 'Parts' }).click();
        await page.locator('.cad-board-row', { hasText: 'U1' }).click();
        assert.match(await page.locator('.cad-bom-table tr.is-selected').textContent(), /U1/);
        await done(page);
    });

    test("an interactive BOM's sides, and the edge over its table", async () => {
        const page = await visit(file('ibom.html', ibomPage()));
        const shown = () => page.locator('.cad-board-layer .cad-bulb[aria-pressed="true"]').evaluateAll((all) => all.map((one) => one.title.replace('Hide ', '')));
        assert.ok((await shown()).includes('Top copper') && !(await shown()).includes('Bottom copper'));
        await press(page, 'Bottom');
        assert.ok((await shown()).includes('Bottom copper') && !(await shown()).includes('Top copper'));
        const [table, edge] = [page.locator('.cad-bom'), page.locator('.cad-bom-edge')];
        const height = async () => Math.round((await table.boundingBox()).height);
        const before = await height();
        const { x, y, width, height: thick } = await edge.boundingBox();
        await page.mouse.move(x + width / 2, y + thick / 2);
        await page.mouse.down();
        await page.mouse.move(x + width / 2, y + thick / 2 - 90, { steps: 4 });
        await page.mouse.up();
        assert.ok(Math.abs(await height() - before - 90) <= 1);
        await edge.press('ArrowDown');
        assert.ok(Math.abs(await height() - before - 66) <= 1);
        await picture(page, 'ibom-resized');
        await edge.dblclick();
        assert.equal(await height(), before);
        await done(page);
    });

    test('? lists the keys of the view that is open', async () => {
        const page = await visit(zip('blinky.zip', kicadProject()));
        const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
        await page.keyboard.press('Shift+?');
        await list.waitFor();
        assert.match(await list.textContent(), /Top copperPage Up/);
        const [box, stage] = [await list.boundingBox(), await page.locator('.cad-stage').boundingBox()];
        assert.ok(box.x >= stage.x && box.y >= stage.y && box.x + box.width <= stage.x + stage.width && box.y + box.height <= stage.y + stage.height, JSON.stringify({ box, stage }));
        await picture(page, 'shortcuts-board');
        await page.keyboard.press('Alt+3');
        await drawn(page);
        assert.match(await list.textContent(), /Hide or show the selectedV/);
        await page.keyboard.press('Escape');
        await list.waitFor({ state: 'hidden' });
        // The site has the button in the bar at the top, and nowhere else.
        const button = page.getByRole('button', { name: 'Keyboard shortcuts' });
        assert.equal(await button.count(), 1);
        await page.locator('.bar #shortcuts').click();
        await list.waitFor();
        await button.click();
        await list.waitFor({ state: 'hidden' });
        await page.click('#another');
        assert.equal(await page.locator('#shortcuts').isVisible(), false);
        await done(page);
    });

    test('on a phone, and following a change of theme', async () => {
        const page = await visit(zip('blinky.zip', kicadProject()), { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        await picture(page, 'board-phone');
        await press(page, 'Schematic');
        await drawn(page);
        const corner = () => page.locator('.cad-board-pane:not([hidden]) canvas').evaluate((canvas) => [...canvas.getContext('2d').getImageData(3, 3, 1, 1).data].join());
        const light = await corner();
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.waitForTimeout(500);
        assert.notEqual(await corner(), light);
        await done(page);
    });
});
