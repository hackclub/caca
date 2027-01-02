import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { chromium } from 'playwright';
import { createLcsc } from '../../server/lcsc.js';
import { createProxy } from '../../server/proxy.js';
import { createServer } from '../../server/server.js';
import { dxfCircle, glbBox, mtl, objBox, stepBox, stlBox, threemfBox, zipOf } from '../files.js';

// The built site in a real browser, served as it is on a server. Pictures of
// what it showed go in test-results/.

const PICTURES = 'test-results';
const listen = (server) => new Promise((resolve) => { server.listen(0, '127.0.0.1', () => resolve(server.address().port)); });
const file = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });

let browser;
let server;
let home;
// A site that lets other pages in, one that doesn't, and what was asked of it.
let files;
let filesPort;
// Sends the rest of the slow file.
let finishSlow;
before(async () => {
    await mkdir(PICTURES, { recursive: true });
    files = http.createServer((request, response) => {
        const { pathname } = new URL(request.url, 'http://x');
        const headers = pathname.startsWith('/open/') ? { 'Access-Control-Allow-Origin': '*' } : {};
        // Half of a file, and the rest when the test says. (With a kind of its
        // own, so that the browser doesn't wait for more to tell what it is.)
        if (pathname.endsWith('/slow.obj')) {
            const whole = Buffer.from('# nothing\n'.repeat(200_000) + Buffer.from(objBox([10, 20, 30])));
            const half = Math.ceil(whole.length / 2);
            response.writeHead(200, { ...headers, 'Content-Type': 'model/obj', 'X-Content-Type-Options': 'nosniff', 'Content-Length': whole.length });
            response.write(whole.subarray(0, half));
            finishSlow = () => response.end(whole.subarray(half));
        } else if (pathname.endsWith('.stl')) response.writeHead(200, { ...headers, 'Content-Length': stlBox([10, 20, 30]).length }).end(stlBox([10, 20, 30]));
        // What a site does with a file only its members can have.
        else if (pathname.endsWith('/members.f3d')) response.writeHead(302, { ...headers, Location: 'page' }).end();
        else if (pathname.endsWith('/page')) response.writeHead(200, { ...headers, 'Content-Type': 'text/html' }).end('<p>hello');
        // A repo, as Forgejo and Gitea have it.
        else if (pathname === '/o/r') response.writeHead(200, { 'Content-Type': 'text/html' }).end('<p>o/r');
        else if (pathname === '/api/v1/repos/o/r') response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"default_branch":"main","empty":false}');
        else if (pathname === '/api/v1/repos/o/r/git/trees/main') response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ truncated: false, tree: [{ path: 'cad', type: 'tree', mode: '040000' }, { path: 'cad/box.stl', type: 'blob', mode: '100644', size: 684 }, { path: 'LICENSE', type: 'blob', mode: '100644', size: 20 }] }));
        else if (pathname === '/api/v1/repos/o/r/raw/LICENSE') response.writeHead(200, { 'Content-Type': 'text/plain' }).end('Do what you like.');
        else response.writeHead(404, headers).end();
    });
    filesPort = await listen(files);
    // Stands in for LCSC, which has no C404.
    const lcsc = createLcsc({ fetch: async (address) => {
        const part = new URL(address).searchParams.get('productCode');
        return Response.json({ code: 200, result: part === 'C404' ? null : { productCode: part, stockNumber: part === 'C1525' ? 0 : 30, minBuyNumber: 20, split: 20, productPriceList: [{ ladder: 20, usdPrice: 0.05 }] } });
    } });
    server = await createServer({ lcsc, proxy: createProxy({ isPublic: (address) => address === '127.0.0.1', ports: [String(filesPort)] }) });
    home = `http://127.0.0.1:${await listen(server)}/`;
    browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
});
after(async () => {
    await browser?.close();
    for (const one of [server, files]) { one?.closeAllConnections(); one?.close(); }
});

// A page that remembers what it asked for and what went wrong.
async function visit(address = home, options = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
    const page = await context.newPage();
    page.asked = [];
    page.wrong = [];
    page.on('request', (request) => { if (/^https?:/.test(request.url())) page.asked.push(request.url()); });
    page.on('pageerror', (error) => page.wrong.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') page.wrong.push(message.text()); });
    await page.goto(address);
    return page;
}
const drawn = (page) => page.locator('.cad-stage > canvas').waitFor({ timeout: 60_000 });
const picture = (page, name) => page.screenshot({ path: `${PICTURES}/${name}.png` });
const summary = (page) => page.locator('#summary').textContent();

// The viewer by itself, in a page of its own, for designs made up in a test.
async function viewerPage() {
    const page = await browser.newPage();
    const root = new URL('../../', import.meta.url);
    await page.route('http://viewer.test/**', async (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><script type="importmap">${JSON.stringify({ imports: {
            three: '/node_modules/three/build/three.module.js', 'three/addons/': '/node_modules/three/examples/jsm/',
            '@arcaege/unc': '/node_modules/@arcaege/unc/src/index.js', '@arcaege/unc/kit': '/node_modules/@arcaege/unc/src/kit.js', fzstd: '/node_modules/fzstd/esm/index.mjs',
        } })}</script><link rel="stylesheet" href="/viewer/viewer.css"><div id="now" style="height:300px"></div><div id="later" style="height:300px"></div>` });
        const body = await readFile(new URL(`.${pathname}`, root)).catch(() => null);
        return body ? route.fulfill({ body, contentType: pathname.endsWith('.css') ? 'text/css' : 'text/javascript' }) : route.fulfill({ status: 404 });
    });
    await page.goto('http://viewer.test/');
    return page;
}

describe('opening files', () => {
    for (const [name, bytes, says] of [
        ['box.stl', stlBox([10, 20, 30]), /1 body/],
        ['box.step', stepBox([10, 20, 30]), /1 body/],
        ['box.3mf', threemfBox([10, 20, 30]), /1 body/],
        ['box.glb', glbBox([0.01, 0.02, 0.03]), /1 body/],
        ['circle.dxf', dxfCircle(5), /./],
    ]) {
        test(`${name} opens, and nothing leaves the computer`, async () => {
            const page = await visit();
            await page.setInputFiles('#files', file(name, bytes));
            await drawn(page);
            assert.match(await summary(page), says);
            assert.equal(await page.locator('#file').textContent(), name);
            assert.deepEqual(page.asked.filter((url) => !url.startsWith(home)), []);
            assert.deepEqual(page.asked.filter((url) => url.includes('/proxy')), []);
            assert.deepEqual(page.wrong, []);
            await picture(page, name.replace('.', '-'));
            await page.context().close();
        });
    }

    test('several files: an OBJ finds its colours', async () => {
        const page = await visit();
        await page.setInputFiles('#files', [file('box.obj', objBox([10, 20, 30], 'paint.mtl')), file('paint.mtl', mtl()), file('notes.txt', new TextEncoder().encode('one\ntwo')), file('boot.asm', new TextEncoder().encode('start:\n    rjmp start\n'))]);
        await drawn(page);
        assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').textContent(), 'box.obj');
        await picture(page, 'several-files');
        await page.getByRole('button', { name: /notes\.txt/ }).first().click();
        await page.locator('.cad-file-text', { hasText: 'two' }).waitFor();
        // Solid Edge's assemblies are .asm as well.
        await page.getByRole('button', { name: /boot\.asm/ }).first().click();
        await page.locator('.cad-file-text', { hasText: 'rjmp' }).waitFor();
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });

    test('a zip shows its files and the model it is for', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('project.zip', zipOf({ 'cad/box.step': stepBox([10, 20, 30]), 'print/box.stl': stlBox([10, 20, 30]), 'print/a part with quite a long name that does not fit.stl': stlBox([1, 2, 3]), 'readme.md': new TextEncoder().encode('# hi') })));
        await drawn(page);
        assert.equal(await page.locator('#file').textContent(), 'project.zip');
        assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').textContent(), 'box.step');
        await picture(page, 'zip');
        const list = await page.evaluate(() => {
            const pane = document.querySelector('.cad-files-pane');
            const row = document.querySelector('button.cad-files-row');
            return { text: Number.parseFloat(getComputedStyle(row).fontSize), row: row.getBoundingClientRect().height, spills: pane.scrollWidth > pane.clientWidth };
        });
        assert.deepEqual(list, { text: 15.625, row: 30, spills: false });
        await page.context().close();
    });

    test('Markdown is laid out, with nothing in it that runs or calls out', async () => {
        const page = await visit();
        const away = `http://127.0.0.1:${filesPort}/open/seen.png`;
        const readme = [
            '# Lamp', '', 'Print **two**. See [the wiring](#the-wiring), [the site](https://example.com/a) or [this](javascript:window.ran=1).', '',
            '| Part | Count |', '| --- | ---: |', '| Arm | 2 |', '', '- [x] Print', '- [ ] Wire', '', '```python', 'def turn(angle):', '    return angle * 2  # degrees', '```', '',
            '![The arm](pictures/my%20arm.svg) ![Seen](' + away + ')', '',
            `<script>window.ran = 1</script><img src="x" onerror="window.ran = 1"><img src="${away}?raw"><iframe src="${away}?frame"></iframe>`, '',
            '<style>body { display: none }</style><form action="/x"><input name="password"><button>Sign in</button></form>', '',
            '<div style="position: fixed; inset: 0" id="view" class="start" onclick="window.ran = 1">plain</div>', '', '## The wiring', '', 'Red to red.',
        ].join('\n');
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><script>window.ran = 1</script><rect width="40" height="20"/></svg>';
        const bytes = (text) => new TextEncoder().encode(text);
        await page.setInputFiles('#files', file('lamp.zip', zipOf({ 'lamp/box.stl': stlBox([10, 20, 30]), 'lamp/README.md': bytes(readme), 'lamp/pictures/my arm.svg': bytes(svg) })));
        await page.locator('.cad-files').getByText('README.md').click();
        const shown = page.locator('.markdown');
        await shown.waitFor();
        assert.equal(await shown.locator('h1').textContent(), 'Lamp');
        assert.equal(await shown.locator('td').count(), 2);
        assert.equal(await shown.locator('input[type="checkbox"]:disabled').count(), 2);
        assert.equal(await shown.locator('input').count(), 2);
        assert.equal(await shown.locator('pre .hljs-keyword').first().textContent(), 'def');
        assert.equal(await shown.locator('script, iframe, style, form, button, [id], [style], [onclick], [onerror]').count(), 0);
        assert.equal(await shown.locator('a[href^="javascript"]').count(), 0);
        assert.equal(await shown.getByText('the site').getAttribute('rel'), 'noopener noreferrer');
        // The picture in the zip shows. The one from elsewhere is only a link.
        await page.waitForFunction(() => document.querySelector('.markdown img[alt="The arm"]')?.naturalWidth === 40);
        assert.equal(await shown.locator('a.markdown-picture').first().getAttribute('href'), away);
        await shown.getByText('the wiring', { exact: true }).click();
        assert.equal(page.url(), home);
        assert.deepEqual(page.asked.filter((url) => !url.startsWith(home)), []);
        assert.equal(await page.evaluate(() => window.ran), undefined);
        assert.deepEqual(page.wrong, []);
        await picture(page, 'markdown');
        await page.context().close();
    });

    test('callouts, as GitHub and Obsidian write them', async () => {
        const page = await visit();
        const text = [
            '> [!NOTE]', '> Uses **M3** screws.', '', '> [!danger] Mind the *blade*', '> It is sharp.', '>', '> - Gloves', '',
            '> [!tip]- Folded', '> Hidden at first.', '', '> [!IMPORTANT]', '> Read this.', '', '> [!warning] Only a title', '', '> [!made-up] <img src=x onerror="window.ran=1">Odd', '> Still shown.', '',
            '> Just a quote, with [!NOTE] in it.',
        ].join('\n');
        await page.setInputFiles('#files', file('notes.md', text));
        const boxes = page.locator('.callout');
        await boxes.first().waitFor();
        assert.deepEqual(await boxes.evaluateAll((all) => all.map((box) => box.className.replace('callout is-', ''))), ['note', 'caution', 'tip', 'important', 'warning', 'note']);
        assert.deepEqual(await page.locator('.callout-title').evaluateAll((all) => all.map((title) => title.textContent.trim())), ['Note', 'Mind the blade', 'Folded', 'Important', 'Only a title', 'xOdd']);
        assert.equal(await boxes.nth(0).locator('p:not(.callout-title)').textContent(), 'Uses M3 screws.');
        assert.equal(await boxes.nth(1).locator('.callout-title em').textContent(), 'blade');
        assert.equal(await boxes.nth(1).locator('li').count(), 1);
        assert.equal(await page.getByText('Hidden at first.').isVisible(), false);
        await page.getByText('Folded').click();
        assert.equal(await page.getByText('Hidden at first.').isVisible(), true);
        assert.equal(await page.locator('blockquote').count(), 1);
        assert.equal(await page.evaluate(() => window.ran), undefined);
        await picture(page, 'callouts');
        await page.context().close();
    });

    test('code is in colours, and plain text stays plain', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('case.scad', '// <img src=x onerror=1>\nfor (i = [0:3]) cube(10);\n'));
        await page.locator('.code .hljs-keyword').first().waitFor();
        assert.equal(await page.locator('.code code').textContent(), '// <img src=x onerror=1>\nfor (i = [0:3]) cube(10);\n');
        assert.equal(await page.locator('.code-lines').textContent(), '1\n2');
        assert.equal(await summary(page), '2 lines');
        assert.equal(await page.locator('.code img').count(), 0);
        const colour = () => page.locator('.code .hljs-keyword').first().evaluate((element) => getComputedStyle(element).color);
        const before = await colour();
        await page.emulateMedia({ colorScheme: 'dark' });
        assert.notEqual(await colour(), before);
        await picture(page, 'code');
        await page.context().close();

        const other = await visit();
        await other.setInputFiles('#files', file('notes.txt', '# not a heading\n'));
        await other.locator('.cad-file-text').waitFor();
        assert.equal(await other.locator('.cad-file-text').textContent(), '# not a heading\n');
        assert.equal(await other.locator('.markdown, .code').count(), 0);
        await other.context().close();
    });

    test('a dropped file opens', async () => {
        const page = await visit();
        const data = await page.evaluateHandle((bytes) => {
            const transfer = new DataTransfer();
            transfer.items.add(new File([new Uint8Array(bytes)], 'dropped.stl'));
            return transfer;
        }, [...stlBox([5, 5, 5])]);
        await page.dispatchEvent('body', 'dragenter', { dataTransfer: data });
        await picture(page, 'dragging');
        await page.dispatchEvent('body', 'drop', { dataTransfer: data });
        await drawn(page);
        assert.equal(await page.locator('#file').textContent(), 'dropped.stl');
        assert.equal(await page.locator('#over').isVisible(), false);
        await page.context().close();
    });

    test('the line numbers stay beside their lines, and stay put', async () => {
        const page = await visit();
        const lines = Array.from({ length: 120 }, (_, k) => (k === 60 ? `x = "${'long '.repeat(400)}"` : k % 9 ? `turn(${k})  # é 日本 🚀` : ''));
        await page.setInputFiles('#files', file('long.py', new TextEncoder().encode(lines.join('\n'))));
        await page.locator('.code .hljs-number').first().waitFor();
        const heights = () => page.evaluate(() => ['.code-lines', '.code code'].map((which) => document.querySelector(which).getBoundingClientRect().height));
        const [numbers, code] = await heights();
        assert.ok(Math.abs(numbers - code) < 1, `the numbers are ${numbers} tall and the code ${code}`);
        const left = async () => (await page.locator('.code-lines').boundingBox()).x;
        const before = await left();
        await page.locator('.code').evaluate((box) => { box.scrollLeft = 1e6; box.scrollTop = 500; });
        assert.equal(await left(), before);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        // Selecting all of it copies the code alone.
        assert.equal(await page.evaluate(() => { getSelection().selectAllChildren(document.querySelector('.code')); return getSelection().toString().includes('119\n120'); }), false);
        await picture(page, 'line-numbers');
        await page.context().close();
    });

    test('a parts list says what it adds up to', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('bom.csv', 'Part,Quantity,Cost\nMotor,2,$10.00\nScrew,10,$0.50\n'));
        const line = page.locator('.csv-cost');
        await line.waitFor();
        assert.equal(await line.textContent(), 'Adds up to $10.50 from the Cost column (Quantity × Cost gives $25.00) across 2 rows.');
        await page.context().close();
    });

    test('LCSC parts with no cost are looked up', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('bom.csv', 'Reference,Qty,Supplier Part\n"C1,C2",2,C96446\nR1,1,C404\nC3,1,C1525\nC4,40,C1526\n'));
        await page.locator('.csv-lcsc strong').waitFor();
        assert.equal(await page.locator('.csv-lcsc').textContent(), 'US$4.00 at LCSC for 3 of 4 parts, with its minimum quantities. Just the quantities listed come to US$2.15. Of those, 1 is out of stock and 1 is low on stock. No price for C404. Prices are before shipping and tax.');
        // Beside each part, lined up, and no part of the cell's own text.
        const cells = await page.locator('.csv .has-side').evaluateAll((all) => all.map((cell) => [cell.textContent, ...[...cell.querySelectorAll('[data-says]')].map((slot) => slot.dataset.says)]));
        assert.deepEqual(cells, [
            ['Supplier Part', 'LCSC each', 'To order', ''],
            ['C96446', '$0.0500', '$1.00', ''],
            ['C404', 'No price', '', ''],
            ['C1525', '$0.0500', '$1.00', 'Out of stock'],
            ['C1526', '$0.0500', '$2.00', 'Only 30 left'],
        ]);
        const edges = await page.locator('.csv .csv-order').evaluateAll((all) => all.map((slot) => slot.getBoundingClientRect().right));
        assert.ok(Math.max(...edges) - Math.min(...edges) < 1);
        assert.equal(await page.locator('.csv .is-short').count(), 2);
        await picture(page, 'csv-lcsc');
        await page.context().close();
    });

    test('a CSV is a table, with its web addresses as links', async () => {
        const page = await visit();
        const text = [
            '\ufeffPart;Count;Where', '"Nut; M3";10;"See https://example.com/nuts_(m3), or ask."', 'Bolt;4;"javascript:window.ran=1"', '<img src=x onerror="window.ran=1">;7;data:text/html,hello',
            'Washer;1200;"=HYPERLINK(""http://example.com/w"";""Washers"")"', `Plate;1;"${'A long note. '.repeat(40)}\nhttps://example.com/end"`, '',
        ].join('\r\n');
        await page.setInputFiles('#files', file('parts.csv', text));
        const shown = page.locator('.csv');
        await shown.locator('tbody td a').first().waitFor();
        assert.deepEqual(await shown.locator('thead th').allTextContents(), ['', 'Part', 'Count', 'Where']);
        assert.equal(await summary(page), '5 rows · 3 columns');
        assert.equal(await shown.locator('tbody td:not([colspan])').first().textContent(), 'Nut; M3');
        assert.equal(await shown.locator('td.is-number').first().evaluate((cell) => getComputedStyle(cell).textAlign), 'right');
        const links = await shown.locator('a').evaluateAll((all) => all.map((link) => [link.textContent, link.getAttribute('href'), link.target, link.rel]));
        const how = ['_blank', 'noopener noreferrer nofollow'];
        assert.deepEqual(links, [['https://example.com/nuts_(m3)', 'https://example.com/nuts_(m3)', ...how], ['http://example.com/w', 'http://example.com/w', ...how]]);
        assert.equal(await shown.getByText('javascript:window.ran=1', { exact: true }).locator('a').count(), 0);
        assert.equal(await shown.locator('img').count(), 0);

        // A cell too long for its column is read in full under the table.
        const cell = page.locator('.csv-cell');
        assert.equal(await cell.isVisible(), false);
        await shown.getByText('A long note.').first().click();
        assert.equal(await cell.locator('a').getAttribute('href'), 'https://example.com/end');
        await picture(page, 'csv');
        await cell.getByRole('button', { name: 'Close' }).click();
        assert.equal(await cell.isVisible(), false);
        // The row numbers aren't part of what is copied.
        assert.equal(await page.evaluate(() => { getSelection().selectAllChildren(document.querySelector('.csv tbody')); return /\b5\b/.test(getSelection().toString()); }), false);
        assert.equal(await page.evaluate(() => window.ran), undefined);
        assert.deepEqual(page.asked.filter((url) => !url.startsWith(home)), []);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });

    test('a long CSV draws only the rows in view, and its header stays', async () => {
        const page = await visit();
        const columns = Array.from({ length: 30 }, (_, k) => `Reading ${k + 1}`);
        const rows = Array.from({ length: 60_000 }, (_, k) => [`row ${k + 1}`, ...columns.map((_, n) => (k * 7 + n) % 1000)].join(','));
        await page.setInputFiles('#files', file('log.csv', [['Name', ...columns].join(','), ...rows].join('\n')));
        await page.locator('.csv tbody td').getByText('row 1', { exact: true }).waitFor();
        assert.equal(await summary(page), '60,000 rows · 31 columns');
        const drawnRows = () => page.locator('.csv tbody tr[data-at]').count();
        assert.ok(await drawnRows() < 100, `${await drawnRows()} rows are drawn`);
        const place = () => page.evaluate(() => {
            const at = (which) => { const { x, y } = document.querySelector(which).getBoundingClientRect(); return [x, y]; };
            return { box: at('.csv-scroll'), corner: at('.csv thead .csv-number'), name: at('.csv thead th:nth-child(2)') };
        });
        const before = await place();
        await page.locator('.csv-scroll').evaluate((box) => { box.scrollTop = 31 * 30_000; box.scrollLeft = 300; });
        await page.locator('.csv tbody td').getByText('row 30001', { exact: true }).waitFor();
        const after = await place();
        assert.deepEqual(after.corner, before.corner);
        assert.equal(after.name[1], before.name[1]);
        assert.ok(after.name[0] < before.name[0] - 200, 'the columns move sideways');
        assert.ok(await drawnRows() < 100, `${await drawnRows()} rows are drawn`);
        // The rows are where their numbers say, right under the header.
        const gap = await page.evaluate(() => document.querySelector('.csv tr[data-at="30001"]').getBoundingClientRect().top - document.querySelector('.csv thead th').getBoundingClientRect().bottom);
        await page.locator('.csv-scroll').evaluate((box) => { box.scrollTop = 1e9; });
        const last = page.locator('.csv tbody td').getByText('row 60000', { exact: true });
        await last.waitFor();
        const bottom = await last.boundingBox();
        // (A box that isn't a whole number of pixels tall scrolls to within one.)
        assert.ok(bottom.y + bottom.height < 801, `the last row ends at ${bottom.y + bottom.height} of 800`);
        assert.ok(Math.abs(gap) < 2, `row 30001 is ${gap} from the header`);
        // It is as wide as the page, and no wider.
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await picture(page, 'csv-long');
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });

    test('a file of no known kind opens if it is text', async () => {
        const text = (words) => new TextEncoder().encode(words);
        const page = await visit();
        await page.setInputFiles('#files', file('ender3.kinematics', text('[stepper_x]\nstep_pin = PC2\n')));
        await page.locator('.cad-file-text', { hasText: 'step_pin' }).waitFor();
        assert.equal(await summary(page), '2 lines');
        await page.setInputFiles('#files', file('things.zip', zipOf({ 'things/LICENSE': text('Do what you like.'), 'things/box.stl': stlBox([1, 2, 3]), 'things/thumb.cache': Uint8Array.from({ length: 900 }, (_, k) => k % 256) })));
        await drawn(page);
        await page.locator('.cad-files').getByText('LICENSE').click();
        await page.locator('.cad-file-text', { hasText: 'Do what you like.' }).waitFor();
        await page.locator('.cad-files').getByText('thumb.cache').click();
        await page.getByText("This isn't text or a design").waitFor();
        assert.equal(await page.locator('.cad-file-text').count(), 0);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });

    test('a file it can\'t show, and a damaged one, say so', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('thumbs.cache', [0, 1, 2, 3]));
        await page.getByText("caca can't preview thumbs.cache.").waitFor();
        await picture(page, 'cannot-preview');
        await page.setInputFiles('#files', file('broken.stl', new TextEncoder().encode('nothing like a mesh')));
        await page.locator('.cad-status', { hasText: "Couldn't preview this file" }).waitFor();
        await page.context().close();
    });
});

describe('opening links', () => {
    const paste = async (page, link) => { await page.fill('#link', link); await page.getByRole('button', { name: 'Open', exact: true }).click(); };

    test('a site that lets pages in is asked directly', async () => {
        const page = await visit();
        await paste(page, `http://127.0.0.1:${filesPort}/open/box.stl`);
        await drawn(page);
        assert.deepEqual(page.asked.filter((url) => url.includes('/proxy')), []);
        assert.match(page.url(), /#url=http/);
        await page.goBack();
        await page.locator('#start').waitFor();
        await page.context().close();
    });
    test('a bar shows how much of a download has come, and goes when it is done', async () => {
        const page = await visit();
        await paste(page, `http://127.0.0.1:${filesPort}/open/slow.obj`);
        const bar = page.locator('#status .cad-progress');
        await page.locator('#status .cad-progress[aria-valuenow="50"]').waitFor();
        assert.match(await page.locator('#status-text').textContent(), /^Downloading .* MB of .* MB…$/);
        assert.equal(await page.getByRole('progressbar', { name: /^Downloading/ }).count(), 1);
        // Shown after its moment's wait, and filled half way.
        await page.waitForFunction(() => {
            const bar = document.querySelector('#status .cad-progress');
            const whole = bar.getBoundingClientRect();
            const filled = bar.firstChild.getBoundingClientRect().right - whole.left;
            return getComputedStyle(bar).opacity === '1' && whole.width > 200 && Math.abs(filled / whole.width - 0.5) < 0.01;
        });
        await picture(page, 'link-downloading');
        finishSlow();
        await drawn(page);
        assert.equal(await bar.isVisible(), false);
        assert.equal(await page.locator('.cad-stage .cad-progress').isVisible(), false);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });
    test('a download that is cancelled leaves no bar', async () => {
        const page = await visit();
        await paste(page, `http://127.0.0.1:${filesPort}/open/slow.obj`);
        await page.locator('#status .cad-progress[aria-valuenow="50"]').waitFor();
        await page.getByRole('button', { name: 'Cancel' }).click();
        await page.locator('#status').waitFor({ state: 'hidden' });
        await paste(page, 'nothing');
        await page.getByText("That isn't a link").waitFor();
        assert.equal(await page.locator('#status .cad-progress').isVisible(), false);
        await page.context().close();
    });
    test("a site that doesn't goes through the proxy", async () => {
        const page = await visit(`${home}#url=${encodeURIComponent(`http://127.0.0.1:${filesPort}/closed/box.stl`)}`);
        await drawn(page);
        assert.equal(page.asked.filter((url) => url.includes('/proxy?url=')).length, 1);
        assert.equal(await page.locator('#file').textContent(), 'box.stl');
        await page.context().close();
    });
    test('with no proxy it says what to do', async () => {
        const plain = await createServer({ proxy: null });
        const page = await visit(`http://127.0.0.1:${await listen(plain)}/`);
        await paste(page, `http://127.0.0.1:${filesPort}/closed/box.stl`);
        await page.getByText("This site doesn't let other pages download its files. Download it, then drop it here.").waitFor();
        assert.equal(await page.locator('#status-link').getAttribute('href'), `http://127.0.0.1:${filesPort}/closed/box.stl`);
        await picture(page, 'link-blocked');
        await page.context().close();
        plain.closeAllConnections();
        plain.close();
    });
    test('a missing file, a page and an Onshape document', async () => {
        const page = await visit();
        await paste(page, `http://127.0.0.1:${filesPort}/open/none.step`);
        await page.getByText("There's no file at that link.").waitFor();
        await paste(page, `http://127.0.0.1:${filesPort}/closed/page`);
        await page.getByText('That link opens a web page, not a file.').waitFor();
        for (const where of ['open', 'closed']) {
            await paste(page, 'nothing');
            await page.getByText("That isn't a link").waitFor();
            await paste(page, `http://127.0.0.1:${filesPort}/${where}/members.f3d`);
            await page.getByText('That file probably needs a sign-in.').waitFor();
            assert.equal(await page.locator('#status-link').isVisible(), true);
        }
        await paste(page, 'https://cad.onshape.com/documents/abc');
        await page.getByText('Export it as STEP and drop that in.').waitFor();
        await page.context().close();
    });
});

describe('opening repos', () => {
    const paste = async (page, link) => { await page.fill('#link', link); await page.getByRole('button', { name: 'Open', exact: true }).click(); };
    const names = (page) => page.locator('.cad-files-file .cad-files-name').allTextContents();
    const blob = (path, body) => ({ path, type: 'blob', mode: '100644', size: body.length });
    // A made-up repo on GitHub, answered for here.
    async function onGitHub(page, files, { limited = false, truncated = false, submodules = 0 } = {}) {
        const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-RateLimit-Remaining, X-RateLimit-Reset' };
        const tree = [...Object.entries(files).map(([path, body]) => blob(path, body)), ...Array.from({ length: submodules }, (_, k) => ({ path: `sub${k}`, type: 'commit', mode: '160000' }))];
        await page.route('https://api.github.com/**', (route) => (limited
            ? route.fulfill({ status: 403, headers: { ...headers, 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String(Math.round(Date.now() / 1000) + 595) }, json: {} })
            : route.fulfill(route.request().url() === 'https://api.github.com/repos/o/r/git/trees/HEAD?recursive=1' ? { headers, json: { truncated, tree } } : { status: 404, headers, json: {} })));
        await page.route('https://raw.githubusercontent.com/**', (route) => {
            const body = files[decodeURIComponent(new URL(route.request().url()).pathname).replace('/o/r/HEAD/', '')];
            return route.fulfill(body ? { headers, body: Buffer.from(body) } : { status: 404, headers });
        });
    }
    const words = (text) => new TextEncoder().encode(text);
    const FILES = { 'cad/box.step': stepBox([10, 20, 30]), 'cad/deep/er/box.stl': stlBox([1, 2, 3]), 'print/box.stl': stlBox([10, 20, 30]), 'readme.md': words('# Box\n\n![A box](cad/box.svg)'), 'cad/box.svg': words('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>') };

    for (const link of ['https://github.com/o/r', 'https://github.com/o/r.git', 'git@github.com:o/r.git']) {
        test(`${link} lists its files, and downloads only its notes and what is opened`, async () => {
            const page = await visit();
            await onGitHub(page, FILES, { submodules: 2 });
            await paste(page, link);
            // The one design in it opens by itself.
            await drawn(page);
            assert.equal(await page.locator('#file').textContent(), 'o/r');
            assert.match(await summary(page), /^5 files · .+ to preview · 2 submodules left out$/);
            assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').textContent(), 'box.step');
            const raw = () => page.asked.filter((url) => url.startsWith('https://raw.')).map((url) => url.split('/HEAD/')[1]);
            // (The notes are looked through for links to Onshape.)
            await page.waitForFunction(() => performance.getEntriesByName('https://raw.githubusercontent.com/o/r/HEAD/readme.md').length);
            assert.deepEqual(raw().sort(), ['cad/box.step', 'readme.md']);
            await page.locator('.cad-files').getByText('readme.md').click();
            await page.waitForFunction(() => document.querySelector('.markdown img[alt="A box"]')?.naturalWidth === 40);
            assert.deepEqual(raw().sort(), ['cad/box.step', 'cad/box.svg', 'readme.md']);
            assert.deepEqual(page.asked.filter((url) => url.includes('/proxy')), []);
            // The address opens it again.
            assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('url'), link);
            await page.locator('.cad-files').getByText('print', { exact: true }).waitFor();
            await page.locator('.cad-files-file', { hasText: 'box.step' }).click();
            await drawn(page);
            // What was downloaded can be saved, after the preview has gone too.
            const [saved] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download box.step' }).click()]);
            assert.equal(saved.suggestedFilename(), 'box.step');
            assert.deepEqual(page.wrong, []);
            await picture(page, 'repo');
            await page.context().close();
        });
    }

    test('a site of its own, that keeps other pages out', async () => {
        for (const link of [`http://127.0.0.1:${filesPort}/o/r`, `http://127.0.0.1:${filesPort}/o/r.git`]) {
            const page = await visit();
            await paste(page, link);
            await page.locator('.cad-files').waitFor();
            assert.deepEqual(await names(page), ['box.stl', 'LICENSE']);
            await page.locator('.cad-files').getByText('LICENSE').click();
            await page.locator('.cad-file-text', { hasText: 'Do what you like.' }).waitFor();
            await page.context().close();
        }
    });

    test('a repo that is not there, and one past the limit with no proxy', async () => {
        const page = await visit();
        await onGitHub(page, FILES);
        await paste(page, 'https://github.com/o/none');
        await page.getByText("There's no repo there, or not that branch or folder.").waitFor();
        assert.equal(await page.locator('#status-link').getAttribute('href'), 'https://github.com/o/none');
        await picture(page, 'repo-missing');
        await page.context().close();

        const plain = await createServer({ proxy: null });
        const other = await visit(`http://127.0.0.1:${await listen(plain)}/`);
        await onGitHub(other, FILES, { limited: true });
        await other.route('https://codeload.github.com/**', (route) => route.abort());
        await paste(other, 'https://github.com/o/r');
        await other.getByText('Try again in 10 minutes, or download it as a zip and drop it here.').waitFor();
        await other.context().close();
        plain.closeAllConnections();
        plain.close();
    });

    test('a repo of many designs shows its readme', async () => {
        for (const other of ['b.SLDASM', 'parts/b.FCStd']) {
            const page = await visit();
            await onGitHub(page, { 'a.SLDASM': words('?'), [other]: words('?'), 'parts/a.stl': stlBox([1, 2, 3]), 'README.md': words('# Many') });
            await paste(page, 'https://github.com/o/r');
            await page.locator('.markdown h1', { hasText: 'Many' }).waitFor();
            assert.equal(await page.locator('.cad-files-row.is-selected .cad-files-name').textContent(), 'README.md');
            await page.context().close();
        }
    });

    test('the design that opens by itself is in view in a long list', async () => {
        const page = await visit();
        await onGitHub(page, { ...Object.fromEntries(Array.from({ length: 80 }, (_, k) => [`docs/${k}.txt`, words('.')])), 'parts/of/it/box.step': FILES['cad/box.step'] });
        await paste(page, 'https://github.com/o/r');
        const row = page.locator('.cad-files-row.is-selected');
        await row.waitFor();
        const { y, height } = await row.boundingBox();
        assert.ok(y > 0 && y + height < 800, `the row is at ${y}`);
        assert.equal(await page.evaluate(() => scrollY), 0);
        await page.context().close();
    });

    test('a very big repo', async () => {
        const page = await visit();
        const many = Object.fromEntries(Array.from({ length: 9000 }, (_, k) => [`parts/${k % 30}/bin ${k % 7}/part ${k}.stl`, stlBox([1, 2, 3])]));
        await onGitHub(page, many, { truncated: true });
        await paste(page, 'https://github.com/o/r');
        await page.getByRole('tab', { name: 'All files' }).click();
        const folder = page.locator('.cad-files-folder', { has: page.locator('summary', { hasText: /^bin 0$/ }) }).last();
        await folder.waitFor();
        assert.match(await summary(page), /^9000 files · .* · too many files to list them all, so paste a folder's address$/);
        // What is in a closed folder waits until it is opened.
        assert.ok(await page.locator('.cad-files-file').count() < 100);
        await folder.locator('summary').click();
        await folder.locator('.cad-files-file').first().click();
        await drawn(page);
        await picture(page, 'repo-big');
        await page.context().close();
    });
});

describe('the look', () => {
    test('the start page says which version it is', async () => {
        const { version } = JSON.parse(await readFile('viewer/package.json', 'utf8'));
        const page = await visit();
        assert.equal(await page.locator('.block-version').textContent(), `v${version}`);
        assert.equal(await page.getByText('<!--').count(), 0);
        await page.context().close();
    });

    test('the emoji by the names colour in under the pointer', async () => {
        const page = await visit();
        const row = page.locator('.block-people');
        // (Without an answer from GitHub, the build leaves the row out.)
        if (await row.count()) {
            const filter = () => row.locator('.block-emoji').evaluate((element) => getComputedStyle(element).filter);
            assert.equal(await filter(), 'grayscale(1)');
            await row.hover();
            await page.waitForFunction(() => getComputedStyle(document.querySelector('.block-emoji')).filter === 'grayscale(0)');
            await page.mouse.move(5, 5);
            await page.waitForFunction(() => getComputedStyle(document.querySelector('.block-emoji')).filter === 'grayscale(1)');
        }
        await page.context().close();
    });

    test('a link to it has a picture to show', async () => {
        const page = await visit();
        const said = await page.locator('meta[property="og:image"]').getAttribute('content');
        assert.match(said, /^https:\/\/caca\.arcaege\.dev\/link-preview\.png\?v=[0-9a-f]{8}$/);
        const image = await page.request.get(new URL(new URL(said).pathname.slice(1) + new URL(said).search, home).href);
        assert.equal(image.status(), 200);
        assert.equal(image.headers()['content-type'], 'image/png');
        assert.deepEqual([(await image.body()).readUInt32BE(16), (await image.body()).readUInt32BE(20)], [1200, 630]);
        await page.context().close();
    });

    test('start page, light, dark and on a phone', async () => {
        for (const [name, options] of [['start-light', {}], ['start-dark', { colorScheme: 'dark' }], ['start-phone', { viewport: { width: 390, height: 844 } }]]) {
            const page = await visit(home, options);
            await page.evaluate(() => document.fonts.ready);
            await picture(page, name);
            const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
            assert.equal(wide, false, `${name} scrolls sideways`);
            await page.context().close();
        }
    });
    test('the 3D view follows the theme while it is open', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('box.stl', stlBox([10, 20, 30])));
        await drawn(page);
        await picture(page, 'viewer-light');
        const before_ = await page.locator('.cad-cube canvas').evaluate((canvas) => canvas.toDataURL());
        const theme = page.locator('#theme');
        assert.equal(await theme.getAttribute('title'), 'Theme: auto (follows your system)');
        await theme.click();
        await page.waitForTimeout(300);
        await picture(page, 'viewer-dark');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.cad-tools .cad-tool')).color), 'rgb(233, 238, 242)');
        await page.reload();
        assert.equal(await theme.getAttribute('title'), 'Theme: night');
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
        assert.ok(before_.length > 100);
        await page.context().close();
    });
    test('a long timeline scrolls instead of stretching the page', async () => {
        for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
            const page = await visit(home, { viewport });
            await page.setInputFiles('#files', 'test/pictures/bracket.FCStd');
            await drawn(page);
            await page.locator('.cad-step').first().waitFor();
            const sizes = await page.evaluate(() => {
                const steps = document.querySelector('.cad-steps');
                const step = steps.querySelector('.cad-step');
                for (let i = 0; i < 200; i++) steps.append(step.cloneNode(true));
                return { page: document.documentElement.scrollWidth, window: innerWidth, view: document.querySelector('.cad').getBoundingClientRect().width, inside: steps.scrollWidth, steps: steps.clientWidth };
            });
            await picture(page, `long-timeline-${viewport.width}`);
            assert.ok(sizes.page <= sizes.window && sizes.view <= sizes.window, `the page grew: ${JSON.stringify(sizes)}`);
            assert.ok(sizes.steps > 100 && sizes.inside > sizes.steps, `the timeline doesn't scroll: ${JSON.stringify(sizes)}`);
            await page.context().close();
        }
    });
    test('a long parts list scrolls, with its title in place', async () => {
        const page = await visit(home, { viewport: { width: 1280, height: 420 } });
        await page.setInputFiles('#files', 'test/pictures/bracket.FCStd');
        await drawn(page);
        for (const name of ['Expand Sketches', 'Expand Origin']) await page.getByRole('button', { name }).first().click();
        const pane = page.locator('.cad-browser');
        const last = page.locator('.cad-browser .cad-row:visible').last();
        const inPane = async () => { const [a, b] = [await last.boundingBox(), await pane.boundingBox()]; return a.y + a.height <= b.y + b.height + 1; };
        assert.equal(await inPane(), false, 'the list is too short to test');
        const title = await page.locator('.cad-pane-title').first().boundingBox();
        await pane.hover();
        await page.mouse.wheel(0, 3000);
        await page.waitForTimeout(300);
        await picture(page, 'long-list');
        assert.equal(await inPane(), true, 'the list does not scroll');
        assert.deepEqual(await page.locator('.cad-pane-title').first().boundingBox(), title);
        await page.context().close();
    });
    test('the whole viewer is bigger here than on a card', async () => {
        const page = await visit();
        await page.setInputFiles('#files', 'test/pictures/bracket.FCStd');
        await drawn(page);
        await page.locator('.cad-step').first().waitFor();
        const sizes = await page.evaluate(() => ['.cad-tools .cad-tool', '.cad-step', '.cad-cube', '.cad-cube canvas', '.cad-row'].map((selector) => {
            const node = document.querySelector(selector);
            return selector === '.cad-tools .cad-tool' ? Number.parseFloat(getComputedStyle(node).fontSize) : node.getBoundingClientRect().height;
        }));
        assert.deepEqual(sizes, [15, 30, 160, 210, 27.5]);
        assert.equal(await page.evaluate(() => {
            const tools = [...document.querySelectorAll('.cad-tools > *')].filter((node) => node.offsetParent);
            return new Set(tools.map((node) => Math.round(node.getBoundingClientRect().top))).size;
        }), 1, 'the toolbar wraps');
        await page.context().close();
    });
    test('a kind of file that is only newly read says so', async () => {
        const page = await visit();
        assert.deepEqual(await page.locator('.kind-new').allTextContents(), ['Inventor beta', 'Solid Edge beta', 'NX beta', 'CATIA beta', 'Rhino beta', 'Alibre beta', 'Parasolid beta', 'ACIS beta', 'USD beta']);
        assert.equal(await page.locator('#beta').isVisible(), false);
        // Even one that doesn't open, and not those that were read before.
        const broken = file('arm.x_t', Buffer.from('nothing of the kind'));
        await page.setInputFiles('#files', broken);
        await page.locator('#beta').waitFor();
        await page.click('#another');
        await page.setInputFiles('#files', file('box.stl', stlBox([10, 20, 30])));
        await drawn(page);
        assert.equal(await page.locator('#beta').isVisible(), false);
        await page.click('#another');
        await page.setInputFiles('#files', file('parts.zip', zipOf({ 'arm.x_t': new TextEncoder().encode('nothing of the kind'), 'box.stl': stlBox([10, 20, 30]) })));
        const row = (name) => page.locator('.cad-files-file', { hasText: name });
        await row('arm.x_t').waitFor();
        assert.equal(await row('arm.x_t').locator('.is-beta').textContent(), 'beta');
        assert.equal(await row('box.stl').locator('.is-beta').count(), 0);
        await row('arm.x_t').click();
        await page.locator('.cad-file-head .is-beta').waitFor();
        await page.context().close();
    });
    test('the view cube keeps clear of the toolbar, however many rows that takes', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('box.step', stepBox([10, 20, 30])));
        await drawn(page);
        // The model is in the middle, and picking it up brings more buttons.
        const { x, y, width, height } = await page.locator('.cad-stage > canvas').boundingBox();
        await page.mouse.dblclick(x + width / 2, y + height / 2);
        await page.locator('.cad-tool', { hasText: 'Rotate' }).waitFor();
        const rows = new Set();
        for (let wide = 1500; wide >= 340; wide -= 40) {
            await page.setViewportSize({ width: wide, height: 800 });
            const [count, meeting] = await page.evaluate(async () => {
                for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame);
                const boxes = (which) => [...document.querySelectorAll(which)].filter((node) => node.offsetParent).map((node) => node.getBoundingClientRect());
                const tools = boxes('.cad-tools .cad-tool');
                const cube = boxes('.cad-cube-home, .cad-cube-turn, .cad-cube-hold');
                return [new Set(tools.map(({ top }) => Math.round(top))).size,
                    tools.filter((tool) => cube.some((one) => tool.bottom > one.top && one.bottom > tool.top && tool.right > one.left && one.right > tool.left)).length];
            });
            rows.add(count);
            assert.equal(meeting, 0, `buttons are over the view cube at ${wide} pixels, in ${count} rows`);
        }
        assert.ok(rows.size > 1, 'the toolbar never took a second row');
        await page.context().close();
    });
    test('the list of files is dragged wider, and stays so', async () => {
        const page = await visit();
        const zip = file('project.zip', zipOf({ 'cad/box.step': stepBox([10, 20, 30]), 'print/box.stl': stlBox([10, 20, 30]) }));
        await page.setInputFiles('#files', zip);
        await drawn(page);
        const width = () => page.locator('.cad-files-pane').evaluate((node) => node.getBoundingClientRect().width);
        const before_ = await width();
        const edge = await page.locator('.files-edge').boundingBox();
        const [x, y] = [edge.x + edge.width / 2, edge.y + edge.height / 2];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 60, y, { steps: 4 });
        await page.mouse.move(x + 120, y, { steps: 4 });
        await picture(page, 'files-dragged');
        await page.mouse.up();
        assert.equal(await width(), before_ + 120);
        await page.reload();
        await page.setInputFiles('#files', zip);
        await drawn(page);
        assert.equal(await width(), before_ + 120);
        const wide = await page.locator('.cad-stage > canvas').evaluate((node) => node.getBoundingClientRect().right);
        assert.ok(Math.abs(wide - await page.evaluate(() => innerWidth)) < 2, 'the model does not fill the rest');
        await page.locator('.files-edge').press('ArrowLeft');
        assert.equal(await width(), before_ + 96);
        const now = await page.locator('.files-edge').boundingBox();
        await page.mouse.move(now.x + now.width / 2, y);
        await page.mouse.down();
        await page.mouse.move(2, y, { steps: 3 });
        await page.mouse.up();
        assert.equal(await width(), 180);
        await page.locator('.files-edge').dblclick();
        assert.equal(await width(), before_);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });
    test('the timeline is only there when there is a history', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('box.step', stepBox([10, 20, 30])));
        await drawn(page);
        assert.equal(await page.locator('.cad-timeline').isVisible(), false);
        const [stage, height] = [await page.locator('.cad-stage').boundingBox(), await page.evaluate(() => innerHeight)];
        assert.ok(Math.abs(stage.y + stage.height - height) < 1.5, 'the model does not reach the bottom');
        await page.setInputFiles('#files', 'test/pictures/bracket.FCStd');
        await page.locator('.cad-step').first().waitFor();
        assert.equal(await page.locator('.cad-timeline').isVisible(), true);
        await page.context().close();
    });
    test('? lists the keys, and Esc closes that alone', async () => {
        const page = await visit();
        await page.setInputFiles('#files', 'test/pictures/bracket.FCStd');
        await drawn(page);
        await page.locator('.cad-marker').waitFor();
        const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
        const section = page.locator('[data-cad-section-panel]');
        await page.keyboard.press('s');
        await section.waitFor();
        await page.keyboard.press('Shift+?');
        await list.waitFor();
        assert.match(await list.textContent(), /Section analysisS/);
        assert.match(await list.textContent(), /One step back/);
        await picture(page, 'shortcuts');
        await page.keyboard.press('Escape');
        await list.waitFor({ state: 'hidden' });
        assert.equal(await section.isVisible(), true);
        // Nor does a click in the view do more.
        await page.keyboard.press('Shift+?');
        await page.locator('.cad-stage > canvas').click({ position: { x: 640, y: 20 }, force: true });
        await list.waitFor({ state: 'hidden' });
        assert.equal(await section.isVisible(), true);
        await page.context().close();
    });
    test('a dialog too tall for its place scrolls under its title', async () => {
        const page = await visit(home, { viewport: { width: 1000, height: 420 } });
        await page.setInputFiles('#files', file('box.stl', stlBox([10, 20, 30])));
        await drawn(page);
        await page.keyboard.press('Shift+?');
        const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
        await list.waitFor();
        await page.waitForTimeout(300);
        const look = () => list.evaluate((panel) => {
            const [head, body] = ['head', 'body'].map((name) => panel.querySelector(`.cad-dialog-${name}`));
            return { top: head.getBoundingClientRect().top, own: panel.scrollTop, inside: body.scrollTop, wide: body.scrollWidth > body.clientWidth };
        });
        const before_ = await look();
        // (It has the keyboard, so the keys scroll it.)
        await page.keyboard.press('PageDown');
        await page.waitForTimeout(500);
        const after_ = await look();
        assert.ok(after_.inside > 0);
        assert.deepEqual([after_.top, after_.own, after_.wide], [before_.top, 0, false]);
        await page.context().close();
    });
    test('a drag with Shift selects bodies with a box, by what is inside or by what it touches', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('box.stl', stlBox([10, 20, 30])));
        await drawn(page);
        const box = await page.locator('.cad-stage > canvas').boundingBox();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        const chosen = () => page.locator('.cad-row.is-selected').count();
        const drag = async (from, to, dotted) => {
            await page.keyboard.down('Shift');
            await page.mouse.move(...from);
            await page.mouse.down();
            await page.mouse.move(...to, { steps: 4 });
            assert.equal(await page.locator('.cad-sweep').evaluate((node) => getComputedStyle(node).borderTopStyle), dotted ? 'dotted' : 'solid');
            await page.mouse.up();
            await page.keyboard.up('Shift');
        };
        // A small box in the middle of it, each way.
        await drag([x - 15, y - 15], [x + 15, y + 15], false);
        assert.equal(await chosen(), 0);
        await drag([x + 15, y - 15], [x - 15, y + 15], true);
        assert.equal(await chosen(), 1);
        await page.context().close();
    });
    test('orthographic turns into perspective, and back into the very same view', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('box.stl', stlBox([10, 20, 30])));
        await drawn(page);
        const canvas = page.locator('.cad-stage > canvas');
        const before = await canvas.screenshot();
        await page.getByRole('button', { name: 'Orthographic' }).click();
        await page.waitForTimeout(700);
        const after = await canvas.screenshot();
        assert.notDeepEqual(after, before);
        await page.getByRole('button', { name: 'Perspective' }).click();
        await page.waitForTimeout(700);
        assert.deepEqual(await canvas.screenshot(), before);
        await page.context().close();
    });
    test('F fits the view and leaves it turned as it was, and Display has the icon of its style', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('box.stl', stlBox([10, 20, 30])));
        await drawn(page);
        const cube = () => page.locator('.cad-cube canvas').evaluate((canvas) => canvas.toDataURL());
        const canvas = page.locator('.cad-stage > canvas');
        await canvas.hover();
        await page.keyboard.down('ArrowRight');
        await page.waitForTimeout(300);
        await page.keyboard.up('ArrowRight');
        await page.mouse.wheel(0, 600);
        await page.waitForTimeout(300);
        const [turned, far] = [await cube(), await canvas.screenshot()];
        await page.keyboard.press('f');
        await page.waitForTimeout(1500);
        assert.equal(await cube(), turned);
        assert.notDeepEqual(await canvas.screenshot(), far);
        const display = page.getByRole('button', { name: 'Display' });
        await display.click();
        const wireframe = page.getByRole('menuitemradio', { name: 'Wireframe' });
        const icon = await wireframe.locator('.cad-icon').innerHTML();
        await wireframe.click();
        // (It takes a moment to turn into it.)
        await page.waitForFunction((is) => [...document.querySelectorAll('.cad-tool .cad-icon')].some((one) => one.innerHTML === is), icon);
        await page.context().close();
    });
    test('the history note floats in the corner and moves nothing', async () => {
        for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
            const page = await visit(home, { viewport });
            await page.setInputFiles('#files', 'test/pictures/bracket.FCStd');
            await drawn(page);
            await page.locator('.cad-play-button').first().waitFor();
            const gap = 8 * await page.locator('.cad-stage').evaluate((node) => Number(getComputedStyle(node).getPropertyValue('--cad-scale')));
            const box = (selector) => page.locator(selector).evaluate((node) => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom }; });
            const stage = await box('.cad-stage');
            const timeline = await box('.cad-timeline');
            await page.locator('.cad-play-button').nth(1).click();
            const note = page.locator('.cad-step-note');
            await note.waitFor();
            assert.match(await note.textContent(), /^Step \d+ of \d+/);
            assert.deepEqual([await box('.cad-stage'), await box('.cad-timeline')], [stage, timeline]);
            const corner = await box('.cad-step-note');
            assert.ok(Math.abs(corner.left - stage.left - gap) < 1.5 && Math.abs(stage.bottom - corner.bottom - gap) < 1.5 && corner.right <= stage.right, JSON.stringify({ stage, corner }));
            await page.waitForTimeout(1500);
            await picture(page, `history-note-${viewport.width}`);
            await page.locator('.cad-step').first().click();
            const panel = await box('.cad-panels > .cad-dialog:not([hidden])');
            const beside = await box('.cad-step-note');
            const browserPane = await box('.cad-browser');
            assert.ok(browserPane.bottom <= beside.top, `the note covers the browser: ${JSON.stringify({ browserPane, beside })}`);
            assert.ok(beside.right <= panel.left || beside.top >= panel.bottom, `the note covers the panel: ${JSON.stringify({ panel, beside })}`);
            await picture(page, `history-note-panel-${viewport.width}`);
            await page.locator('.cad-play-button').last().click();
            await note.waitFor({ state: 'hidden' });
            await page.context().close();
        }
    });
    test('the history plays from where it is, pauses, and stops at the end', async () => {
        const page = await visit();
        await page.setInputFiles('#files', 'test/pictures/bracket.FCStd');
        await drawn(page);
        const play = page.getByRole('button', { name: 'Play the history' });
        const pause = page.getByRole('button', { name: 'Pause' });
        await play.waitFor();
        // Every step the marker stops at, as it does.
        await page.locator('.cad-marker').evaluate((marker) => {
            window.stops = [];
            new MutationObserver(() => window.stops.push(Number(marker.getAttribute('aria-valuenow')))).observe(marker, { attributeFilter: ['aria-valuenow'] });
        });
        const now = () => page.locator('.cad-marker').getAttribute('aria-valuenow').then(Number);
        const total = Number(await page.locator('.cad-marker').getAttribute('aria-valuemax'));
        await play.click();
        await page.waitForFunction(() => window.stops.at(-1) >= 4);
        await picture(page, 'playing');
        await pause.click();
        const paused = await now();
        assert.ok(paused >= 4 && paused < total, `paused at ${paused} of ${total}`);
        await page.waitForTimeout(1500);
        assert.equal(await now(), paused);
        // A step by hand stops it too.
        await play.click();
        await page.waitForFunction((k) => window.stops.at(-1) > k, paused);
        await page.getByRole('button', { name: 'One step back (←)' }).click();
        await play.waitFor();
        const back = await now();
        await page.waitForTimeout(1500);
        assert.equal(await now(), back);
        await play.click();
        await page.waitForFunction((k) => window.stops.at(-1) === k, total, { timeout: 60_000 });
        await play.waitFor();
        await page.locator('.cad-step-note').waitFor({ state: 'hidden' });
        const stops = (await page.evaluate(() => window.stops));
        assert.deepEqual(stops.slice(0, paused + 1), Array.from({ length: paused + 1 }, (_, k) => k));
        assert.deepEqual(stops.slice(stops.lastIndexOf(back)), Array.from({ length: total - back + 1 }, (_, k) => back + k));
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });
    test('a press above the steps brings the marker there', async () => {
        const page = await visit();
        await page.setInputFiles('#files', 'test/pictures/bracket.FCStd');
        await drawn(page);
        await page.locator('.cad-marker').waitFor();
        const now = () => page.locator('.cad-marker').getAttribute('aria-valuenow').then(Number);
        const strip = await page.locator('.cad-strip').boundingBox();
        const step = (k) => page.locator('.cad-step').nth(k).boundingBox();
        const y = strip.y + strip.height / 2;
        const fourth = await step(3);
        assert.ok(strip.y + strip.height <= fourth.y + 0.5 && strip.height > 8, JSON.stringify({ strip, fourth }));
        // Pointed at, it shows where; pressed left of a step's middle, the
        // marker comes before it, and right of it, after.
        await page.mouse.move(fourth.x + 2, y);
        const ghost = await page.locator('.cad-ghost').boundingBox();
        assert.ok(Math.abs(ghost.x + ghost.width / 2 - fourth.x) < 2, JSON.stringify({ ghost, fourth }));
        await picture(page, 'marker-ghost');
        await page.mouse.click(fourth.x + 2, y);
        assert.equal(await now(), 3);
        await page.waitForFunction(() => /^Step 3 of/.test(document.querySelector('.cad-step-note').textContent));
        const second = await step(1);
        await page.mouse.click(second.x + second.width - 2, y);
        assert.equal(await now(), 2);
        // Held, it drags on from there.
        const sixth = await step(5);
        await page.mouse.move(second.x + 2, y);
        await page.mouse.down();
        assert.equal(await now(), 1);
        await page.mouse.move(sixth.x + sixth.width - 2, y, { steps: 4 });
        await page.mouse.up();
        assert.equal(await now(), 6);
        // No settings opened, as a press on a step would.
        assert.equal(await page.locator('.cad-panels > .cad-dialog:not([hidden])').count(), 0);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });
    test('a right click on the play button sets how fast it plays, for next time too', async () => {
        const page = await visit();
        const open = async () => {
            await page.setInputFiles('#files', 'test/pictures/bracket.FCStd');
            await drawn(page);
            await page.getByRole('button', { name: 'Play the history' }).waitFor();
        };
        await open();
        const play = page.getByRole('button', { name: 'Play the history' });
        const menu = page.getByRole('menu', { name: 'Play speed' });
        const speeds = menu.getByRole('menuitemradio');
        const chosen = () => speeds.evaluateAll((all) => all.filter((one) => one.getAttribute('aria-checked') === 'true').map((one) => one.textContent));
        await play.click({ button: 'right' });
        await menu.waitFor();
        assert.deepEqual(await speeds.allTextContents(), ['0.5×', '1×', '2×', '4×', '8×', '16×', '32×']);
        assert.deepEqual(await chosen(), ['1×']);
        // All of it can be seen: nothing cuts it off or covers it.
        assert.ok(await speeds.evaluateAll((all) => all.every((one) => {
            const box = one.getBoundingClientRect();
            return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === one;
        })), 'the menu is covered');
        for (const colorScheme of ['dark', 'light']) {
            await page.emulateMedia({ colorScheme });
            await page.waitForTimeout(300);
            await picture(page, `play-speed-${colorScheme}`);
        }
        // It hasn't started playing, and Esc or a press elsewhere closes it.
        await page.keyboard.press('Escape');
        await menu.waitFor({ state: 'hidden' });
        await play.click({ button: 'right' });
        await page.locator('.cad-stage > canvas').click({ position: { x: 400, y: 40 } });
        await menu.waitFor({ state: 'hidden' });
        await play.waitFor();
        // How long it takes from the third step to the sixth.
        const timed = async () => {
            await page.locator('.cad-marker').evaluate((marker) => {
                window.when = {};
                window.watching?.disconnect();
                window.watching = new MutationObserver(() => { window.when[marker.getAttribute('aria-valuenow')] ??= performance.now(); });
                window.watching.observe(marker, { attributeFilter: ['aria-valuenow'] });
            });
            await play.click();
            await page.waitForFunction(() => window.when[6]);
            await page.getByRole('button', { name: 'Pause' }).click();
            const took = await page.evaluate(() => window.when[6] - window.when[3]);
            await page.locator('.cad-marker').focus();
            await page.keyboard.press('End');
            return took;
        };
        await timed();
        const pick = async (keys) => {
            await play.click({ button: 'right' });
            for (const key of keys) await page.keyboard.press(key);
            await menu.waitFor({ state: 'hidden' });
        };
        await pick(['ArrowUp', 'Enter']);
        const slow = await timed();
        await pick(['ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']);
        const fast = await timed();
        assert.ok(slow > fast * 1.5, `${slow} ms at half speed, ${fast} ms at four times`);
        await page.reload();
        await open();
        await play.click({ button: 'right' });
        assert.deepEqual(await chosen(), ['4×']);
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });
    test("a history that is asked for step by step doesn't play", async () => {
        // What atlantis's Onshape plugin gives it.
        const page = await viewerPage();
        await page.evaluate(async (stl) => {
            const { createUnc } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            const steps = ['Sketch 1', 'Extrude 1'].map((name) => ({ name, title: name, kind: 'sketch', settings: [], parameters: [] }));
            const open = () => createUnc().open(new File([new Uint8Array(stl)], 'box.stl'));
            mount(document.getElementById('now'), { open: async () => Object.assign(await open(), { timeline: steps }) });
            mount(document.getElementById('later'), { open: async () => Object.assign(await open(), { timeline: null, loadTimeline: async () => ({ steps }) }) });
        }, [...stlBox([10, 20, 30])]);
        const labels = async (id) => {
            await page.locator(`#${id} .cad-play-button`).first().waitFor();
            return page.locator(`#${id} .cad-play-button`).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
        };
        const now = await labels('now');
        assert.equal(now[2], 'Play the history');
        assert.deepEqual(await labels('later'), now.filter((label) => label !== 'Play the history'));
        await page.close();
    });
    test('a design made upside down stands on its base, and the button turns it', async () => {
        const page = await viewerPage();
        // A red post on a wide red foot, built downwards: the foot is at the top of Z.
        await page.evaluate(async ({ post, foot }) => {
            const { createUnc } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            const [design, other] = await Promise.all([post, foot].map((stl) => createUnc().open(new File([new Uint8Array(stl)], 'box.stl'))));
            const body = other.components[0].bodies[0];
            for (const points of [body.triangles, body.edges]) for (let i = 0; i < points.length; i += 3) { points[i] -= 1.5; points[i + 1] -= 1.5; points[i + 2] += 4; }
            design.components[0].bodies.push(body);
            for (const each of design.components[0].bodies) each.color = [1, 0, 0];
            mount(document.getElementById('now'), { open: async () => Object.assign(design, { upAxis: '-z' }) });
        }, { post: [...stlBox([10, 10, 40])], foot: [...stlBox([40, 40, 5])] });
        const button = page.locator('#now [data-cad-up]');
        await button.waitFor();
        // How much of the red is in the lower half of the red there is.
        const lower = async () => page.evaluate(async (shot) => {
            const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
            const canvas = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
            canvas.drawImage(picture, 0, 0);
            const { data } = canvas.getImageData(0, 0, picture.width, picture.height);
            const rows = Array.from({ length: picture.height }, (_, y) => {
                let red = 0;
                for (let x = 0; x < picture.width; x++) { const i = (y * picture.width + x) * 4; if (data[i] > 60 && data[i + 1] < data[i] * 0.4 && data[i + 2] < data[i] * 0.4) red++; }
                return red;
            });
            const [first, last] = [rows.findIndex((n) => n > 3), rows.findLastIndex((n) => n > 3)];
            const sum = (list) => list.reduce((a, b) => a + b, 0);
            return sum(rows.slice(Math.round((first + last) / 2))) / sum(rows);
        }, (await page.locator('#now canvas').first().screenshot()).toString('base64'));
        const seen = [];
        for (let k = 0; k < 4; k++) {
            // (It tips over, and that takes a moment.)
            await page.waitForTimeout(800);
            seen.push([await button.textContent(), await lower()]);
            await button.click();
        }
        console.log('red in the lower half:', JSON.stringify(seen));
        assert.deepEqual(seen.map(([label]) => label.trim()), ['-Z up', 'Z up', 'Y up', '-Z up']);
        assert.ok(seen[0][1] > 0.6, `the foot isn't at the bottom: ${seen[0][1]}`);
        assert.ok(seen[1][1] < 0.4, `the foot isn't at the top: ${seen[1][1]}`);
        assert.equal(seen[3][1], seen[0][1]);
        await page.close();
    });
    test('the gaps between parts show in colour, for all of them or those picked', async (t) => {
        const page = await viewerPage();
        // A block 0.2 mm above a plate that is under it, 0.05 mm from a wall on
        // its right that a peg is 0.1 mm into, touching one on its left, and 0.4 mm
        // under a lid.
        const able = await page.evaluate(async (parts) => {
            const { createUnc, measure } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            const designs = await Promise.all(parts.map(({ stl }) => createUnc().open(new File([new Uint8Array(stl)], 'box.stl'))));
            const bodies = designs.map((design, k) => {
                const body = design.components[0].bodies[0];
                for (const points of [body.triangles, body.edges]) for (let i = 0; i < points.length; i++) points[i] += parts[k].at[i % 3];
                return Object.assign(body, { name: parts[k].name });
            });
            designs[0].components[0].bodies = bodies;
            document.getElementById('now').style.cssText = 'width:1200px';
            document.head.append(Object.assign(document.createElement('style'), { textContent: '.cad-root .cad-stage { height: 600px }' }));
            mount(document.getElementById('now'), { open: async () => designs[0] });
            return Boolean(measure.clearances);
        }, [
            { name: 'Block', stl: [...stlBox([20, 20, 20])], at: [0, 0, 0.02] },
            { name: 'Plate', stl: [...stlBox([60, 40, 5])], at: [-2, -1, -0.5] },
            { name: 'Wall', stl: [...stlBox([5, 20, 20])], at: [2.005, 0, 0] },
            { name: 'Stop', stl: [...stlBox([5, 20, 20])], at: [-0.5, 0, 0] },
            { name: 'Lid', stl: [...stlBox([20, 20, 5])], at: [0, 0, 2.06] },
            { name: 'Peg', stl: [...stlBox([10, 5, 5])], at: [2.495, 0.75, 0.75] },
        ]);
        // An older unc doesn't measure them, and then it isn't offered.
        if (!able) { await page.close(); t.skip('this unc has no measure.clearances'); return; }
        const panel = page.locator('#now [data-cad-gaps-panel]');
        const pick = (name, options) => page.locator('#now .cad-row', { has: page.locator('.cad-name', { hasText: new RegExp(`^${name}$`) }) }).locator('.cad-name').click(options);
        // Measured, with the labels in the view.
        const labels = async () => {
            await page.waitForTimeout(100);
            await page.waitForFunction(() => document.querySelector('#now .cad-gap-progress').hidden);
            await page.waitForTimeout(100);
            return page.locator('#now .cad-gap:not([hidden])').evaluateAll((all) => all.map((one) => one.textContent).sort());
        };
        const list = () => panel.locator('li').allTextContents().then((all) => all.sort());
        const chosen = () => page.locator('#now .cad-row.is-selected .cad-name').allTextContents().then((all) => all.sort());
        // How many pixels have about that colour, lit or not.
        const coloured = async ([r, g, b]) => page.evaluate(async ({ shot, wanted }) => {
            const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
            const canvas = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
            canvas.drawImage(picture, 0, 0);
            const { data } = canvas.getImageData(320, 60, 560, 480);
            const size = Math.hypot(...wanted);
            let count = 0;
            for (let i = 0; i < data.length; i += 4) {
                const own = Math.hypot(data[i], data[i + 1], data[i + 2]);
                if (own > 90 && (data[i] * wanted[0] + data[i + 1] * wanted[1] + data[i + 2] * wanted[2]) / own / size > 0.995) count++;
            }
            return count;
        }, { shot: (await page.locator('#now .cad-stage').screenshot()).toString('base64'), wanted: [r, g, b] });
        const [red, blue, amber, green, purple] = [[237, 51, 41], [63, 125, 246], [255, 179, 0], [31, 178, 135], [115, 38, 181]];

        // All of them to begin with. Where they touch there is a colour and no label.
        await page.locator('#now .cad-stage > canvas').first().waitFor();
        await page.mouse.move(600, 560);
        await page.waitForTimeout(300);
        // (The axes have some of those colours too.)
        const before = new Map();
        for (const colour of [red, blue, amber, green, purple]) before.set(colour, await coloured(colour));
        await page.keyboard.press('g');
        assert.deepEqual(await labels(), ['-0.10', '0.05', '0.20', '0.40']);
        for (const [colour, count] of before) assert.ok(await coloured(colour) > count + 200, `no ${colour}`);
        assert.deepEqual(await list(), ['Block, Lid: Top 0.40 mm', 'Block, Plate: Bottom 0.20 mm', 'Block, Stop: Left 0 mm', 'Block, Wall: Right 0.05 mm', 'Plate, Stop: Top 0 mm', 'Plate, Wall: Top 0 mm', 'Wall, Peg: Right -0.10 mm']);
        // It says no more than what the colours are.
        assert.equal((await panel.innerText()).split('\n').filter((line) => !/^(Block|Plate|Wall), /.test(line)).join('').replace(/\s/g, ''), 'TOLERANCES×<00<0.1<0.3<0.5mmLabelsH');
        await page.locator('#now').screenshot({ path: `${PICTURES}/gaps.png` });
        // H hides the labels and not the colours, and so does the button.
        const shownLabels = page.locator('#now .cad-gaps');
        await page.keyboard.press('h');
        assert.equal(await shownLabels.isVisible(), false);
        assert.ok(await coloured(amber) > before.get(amber) + 200);
        await panel.getByRole('button', { name: /^Labels/ }).click();
        assert.equal(await shownLabels.isVisible(), true);
        await page.mouse.move(600, 560);

        // One of them with all that is around it, and then only two.
        await pick('Wall');
        assert.deepEqual(await labels(), ['-0.10', '0.05']);
        assert.deepEqual(await chosen(), ['Wall']);
        await pick('Block');
        assert.deepEqual(await labels(), ['0.05 mm']);
        assert.deepEqual(await chosen(), ['Block', 'Wall']);
        assert.ok(await coloured(amber) > 500);
        // Two are measured however far apart they are.
        await pick('Block');
        await pick('Stop');
        assert.deepEqual(await labels(), ['20.05 mm']);
        // More than two, a range of them too.
        await pick('Block');
        assert.deepEqual(await labels(), ['0.05']);
        assert.deepEqual(await chosen(), ['Block', 'Stop', 'Wall']);
        await page.keyboard.press('Escape');
        assert.deepEqual(await chosen(), []);
        await pick('Block');
        await pick('Plate', { modifiers: ['Shift'] });
        assert.deepEqual(await chosen(), ['Block', 'Lid', 'Peg', 'Plate']);
        assert.deepEqual(await labels(), ['0.20', '0.40', '4.95']);

        // Esc goes back to all, and then ends it.
        await page.keyboard.press('Escape');
        assert.deepEqual(await labels(), ['-0.10', '0.05', '0.20', '0.40']);
        // One that is hidden isn't measured.
        await page.locator('#now .cad-row', { has: page.locator('.cad-name', { hasText: /^Peg$/ }) }).locator('.cad-bulb').click();
        assert.deepEqual(await labels(), ['0.05', '0.20', '0.40']);
        await page.mouse.move(600, 560);
        await page.keyboard.press('Escape');
        assert.equal(await panel.isHidden(), true);
        assert.equal(await coloured(amber), before.get(amber));

        // Clicking in the view picks parts too, and nothing is measured by it.
        await page.keyboard.press('g');
        await page.mouse.click(600, 300);
        assert.equal((await chosen()).length, 1);
        assert.equal(await page.locator('#now [data-cad-measure-panel]').isHidden(), true);
        // The exploded view would make gaps of its own.
        await page.keyboard.press('e');
        assert.equal(await panel.isHidden(), true);
        await page.close();
    });
    test('what a click would select lights up under the pointer, and is what it selects', async () => {
        const page = await viewerPage();
        await page.evaluate(async (stl) => {
            const { createUnc } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            document.getElementById('now').style.cssText = 'width:1200px';
            document.head.append(Object.assign(document.createElement('style'), { textContent: '.cad-root .cad-stage { height: 600px }' }));
            mount(document.getElementById('now'), { open: () => createUnc().open(new File([new Uint8Array(stl)], 'box.stl')) });
        }, [...stlBox([20, 20, 20])]);
        const canvas = page.locator('#now .cad-stage > canvas').first();
        await canvas.waitFor();
        const shot = async () => { await page.waitForTimeout(400); return (await canvas.screenshot()).toString('base64'); };
        // Which pixels two pictures differ in, in the middle, where no panel is:
        // how many, how many as well in another two, and whether they got lighter.
        const changed = (before, after, other = after) => page.evaluate(async (shots) => {
            const [a, b, c] = await Promise.all(shots.map(async (one) => {
                const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${one}`)).blob());
                const context = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
                context.drawImage(picture, 0, 0);
                return context.getImageData(350, 60, 500, 480).data;
            }));
            const differs = (one, two, i) => Math.abs(one[i] - two[i]) + Math.abs(one[i + 1] - two[i + 1]) + Math.abs(one[i + 2] - two[i + 2]) > 30;
            let [count, both, either, lighter] = [0, 0, 0, 0];
            for (let i = 0; i < a.length; i += 4) {
                const [now, then] = [differs(a, b, i), differs(a, c, i)];
                if (now) { count++; lighter += b[i] + b[i + 1] + b[i + 2] - a[i] - a[i + 1] - a[i + 2]; }
                if (now && then) both++;
                if (now || then) either++;
            }
            return { count, alike: either ? both / either : 1, lighter: lighter / count / 3 };
        }, [before, after, other]);
        await page.mouse.move(600, 590);
        const bare = await shot();
        // The top of the box, its left and its right.
        for (const [x, y] of [[600, 200], [510, 360], [690, 360]]) {
            await page.mouse.move(x, y);
            const lit = await shot();
            await page.mouse.down();
            await page.mouse.up();
            const selected = await shot();
            const { count, alike, lighter } = await changed(bare, lit, selected);
            assert.ok(count > 5000 && lighter > 8, `${count} pixels, ${lighter} lighter`);
            assert.ok(alike > 0.8, `only ${alike} of them is what was selected`);
            await page.keyboard.press('Escape');
        }
        await page.locator('#now').screenshot({ path: `${PICTURES}/lit.png` });
        // Out as the pointer leaves, and as the view is dragged.
        await page.mouse.move(600, 200);
        assert.ok((await changed(bare, await shot())).count > 5000);
        await page.mouse.move(600, 700);
        assert.equal((await changed(bare, await shot())).count, 0);
        await page.close();
    });

    test('a history of 1,300 steps keeps up with the marker', async () => {
        const page = await viewerPage();
        await page.evaluate(async (stl) => {
            const { createUnc } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            const timeline = Array.from({ length: 1300 }, (_, k) => ({ name: `Step${k + 1}`, title: 'Extrude', kind: 'extrude', settings: [], parameters: [] }));
            const design = await createUnc().open(new File([new Uint8Array(stl)], 'box.stl'));
            mount(document.getElementById('now'), { open: async () => Object.assign(design, { timeline, rollback: async () => ({ bodies: null, replaces: () => false }) }) });
        }, [...stlBox([10, 20, 30])]);
        const marker = page.locator('#now .cad-marker');
        await marker.waitFor();
        const found = await page.evaluate(async () => {
            const root = document.getElementById('now');
            const marker = root.querySelector('.cad-marker');
            const frame = () => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
            const press = async (key) => {
                const from = performance.now();
                marker.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
                root.querySelector('.cad-steps').getBoundingClientRect();
                const took = performance.now() - from;
                await frame();
                return took;
            };
            await press('Home');
            const start = [marker.getAttribute('aria-valuenow'), root.querySelector('.cad-steps').scrollLeft];
            const times = [];
            for (let k = 0; k < 60; k++) times.push(await press('ArrowRight'));
            const strip = root.querySelector('.cad-strip').getBoundingClientRect();
            const from = performance.now();
            root.querySelector('.cad-strip').dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: strip.left + 200, clientY: strip.top + 2, bubbles: true }));
            const pointed = performance.now() - from;
            const at = marker.getAttribute('aria-valuenow');
            const seen = marker.getBoundingClientRect();
            const track = root.querySelector('.cad-steps').getBoundingClientRect();
            await press('End');
            return { start, at, median: times.sort((a, b) => a - b)[30], pointed, inView: seen.left >= track.left - 1 && seen.right <= track.right + 1, end: marker.getAttribute('aria-valuenow'), scrolled: root.querySelector('.cad-steps').scrollLeft };
        });
        console.log(`1,300 steps: ${found.median.toFixed(1)} ms a move, ${found.pointed.toFixed(1)} ms to point`);
        assert.deepEqual([found.start, found.at, found.inView, found.end], [['0', 0], '60', true, '1300']);
        assert.ok(found.scrolled > 10000, `the end isn't scrolled to: ${JSON.stringify(found)}`);
        assert.ok(found.median < 50, `a move takes ${found.median} ms`);
        await page.close();
    });
    // How far the ground is drawn from the middle of the canvas, in pixels: up,
    // down, left and right of it. The page's own colour goes from top to bottom,
    // so what differs from the left edge is drawn. (All but the blue axis, which
    // stands up from the ground.)
    const drawnTo = async (page, canvas, name) => page.evaluate(async (shot) => {
        const image = await createImageBitmap(await (await fetch(shot)).blob());
        const { width, height } = image;
        const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, width, height);
        const [rows, columns] = [[], []];
        const isBlue = (x) => Array.from({ length: height }, (_, y) => (y * width + x) * 4).filter((k) => data[k + 2] - data[k] > 45).length > 20;
        const blue = new Set(Array.from({ length: width }, (_, x) => x).filter(isBlue).flatMap((x) => [x - 1, x, x + 1]));
        for (let y = 0; y < height; y++) {
            for (let x = 4; x < width; x++) {
                if (blue.has(x)) continue;
                const [here, edge] = [(y * width + x) * 4, (y * width + 1) * 4];
                if (Math.abs(data[here] - data[edge]) + Math.abs(data[here + 1] - data[edge + 1]) + Math.abs(data[here + 2] - data[edge + 2]) > 12) { rows.push(y); columns.push(x); }
            }
        }
        return { up: height / 2 - Math.min(...new Set(rows)), down: Math.max(...new Set(rows)) - height / 2, left: width / 2 - Math.min(...new Set(columns)), right: Math.max(...new Set(columns)) - width / 2 };
    }, `data:image/png;base64,${(await canvas.screenshot({ path: `${PICTURES}/${name}.png` })).toString('base64')}`);
    // A box, with another in a component that is hidden, far away.
    async function boxAndFar(size) {
        const page = await viewerPage();
        await page.evaluate(async (stl) => {
            const { createUnc } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            document.getElementById('now').style.height = '600px';
            document.head.append(Object.assign(document.createElement('style'), { textContent: '#now .cad-stage { height: 560px } #now .cad-browser, #now .cad-cube, #now .cad-tools, #now .cad-dialog { display: none }' }));
            const design = await createUnc().open(new File([new Uint8Array(stl)], 'box.stl'));
            const [component] = design.components;
            const [body] = component.bodies;
            const triangles = Float32Array.from(body.triangles, (value, k) => value + (k % 3 ? 0 : 25000));
            design.components.push({ ...component, name: 'Far', parent: 0, off: true, bodies: [{ ...body, name: 'Far', triangles, edges: null }], sketches: [], planes: [] });
            mount(document.getElementById('now'), { open: async () => design });
        }, [...stlBox(size)]);
        const canvas = page.locator('#now .cad-stage > canvas');
        await canvas.waitFor();
        const { x, y, width, height } = await canvas.boundingBox();
        const drag = async (dx, dy) => {
            await page.mouse.move(x + width / 2, y + height / 2);
            await page.mouse.down();
            await page.mouse.move(x + width / 2 + dx, y + height / 2 + dy, { steps: 24 });
            await page.mouse.up();
            await page.waitForTimeout(500);
        };
        return { page, canvas, height, drag };
    }
    test('the ground is as big as what is shown, and never cut off near you', async () => {
        // A sheet with a ground that is big for its size, seen corner on.
        const { page, canvas, height, drag } = await boxAndFar([45, 45, 1]);
        await drag(0, -height * 0.04);
        await page.mouse.wheel(0, 2000);
        for (const name of ['ground', 'ground-upside-down']) {
            await page.waitForTimeout(300);
            const { up, down, left, right } = await drawnTo(page, canvas, name);
            const said = `${name}: ${JSON.stringify({ up, down, left, right })}`;
            assert.ok(Math.abs(up - down) < (up + down) * 0.08 && up > 20, `cut off, ${said}`);
            assert.ok(left < height * 0.9 && right < height * 0.9, `too big, ${said}`);
            await drag(0, height / 2);
        }
        await page.close();
    });
    test('a drag goes over the top, and with Alt any way round', async () => {
        const { page, canvas, height, drag } = await boxAndFar([10, 20, 30]);
        const shot = (name) => canvas.screenshot({ path: `${PICTURES}/${name}.png` });
        const first = await shot('upright');
        await drag(0, height / 2);
        assert.ok(!first.equals(await shot('upside-down')));
        // All the way round it is as it was.
        await drag(0, height / 2);
        const round = await shot('round');
        assert.ok(Math.abs(round.length - first.length) < first.length * 0.02, `${first.length} and ${round.length}`);
        await page.keyboard.down('Alt');
        await drag(height / 6, height / 6);
        await drag(-height / 6, height / 6);
        const tilted = await shot('tilted');
        await page.keyboard.up('Alt');
        await page.waitForTimeout(500);
        // Nothing levels it when Alt is let go, but the next drag does.
        assert.ok(tilted.equals(await shot('tilted')));
        await drag(6, 0);
        assert.ok(!tilted.equals(await shot('levelled')));
        await page.close();
    });
    test('bodies that were hidden when the file was saved join the list, switched off', async () => {
        const page = await viewerPage();
        await page.evaluate(async (stl) => {
            const { createUnc } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            // A design whose hidden bodies are worked out when asked for: one
            // comes out, and one doesn't.
            const open = (shown, asked) => async () => {
                const design = await createUnc().open(new File([new Uint8Array(stl)], 'box.stl'));
                const [component] = design.components;
                const [body] = component.bodies;
                body.name = 'Body1';
                if (!shown) component.bodies = [];
                component.hidden = ['Body3', 'Body10'];
                design.hiddenBodies = [...component.hidden];
                design.loadHidden = async (options) => {
                    asked.push(options?.ahead || false);
                    if (asked.length > 1) return [];
                    const found = { ...body, name: 'Body3', hidden: true };
                    component.bodies.push(found);
                    component.hidden = design.hiddenBodies = ['Body10'];
                    return [{ component: 0, body: found }];
                };
                return design;
            };
            window.asked = { now: [], later: [] };
            window.said = { now: [], later: [] };
            for (const id of ['now', 'later']) {
                mount(document.getElementById(id), { open: open(id === 'now', window.asked[id]), onSummary: (text) => window.said[id].push(text) });
            }
        }, [...stlBox([10, 20, 30])]);
        const rows = (id) => page.locator(`#${id} .cad-node`, { has: page.locator(':scope > .cad-row > .cad-name', { hasText: /^Body\d/ }) }).evaluateAll((all) => all.map((one) => [
            one.querySelector('.cad-name').textContent, one.querySelector('.cad-bulb')?.getAttribute('aria-pressed') ?? 'none',
        ]));
        await page.locator('#now .cad-bulb[aria-label="Show Body3"]').waitFor({ state: 'attached' });
        assert.deepEqual(await rows('now'), [['Body1', 'true'], ['Body3', 'false'], ['Body10', 'none']]);
        await page.locator('#later .cad-bulb[aria-label="Hide Body3"]').waitFor({ state: 'attached' });
        // With no other body to see, it starts switched on.
        assert.deepEqual(await rows('later'), [['Body3', 'true'], ['Body10', 'none']]);
        assert.deepEqual((await page.evaluate(() => window.asked)).now, [true]);
        assert.equal((await page.evaluate(() => window.asked)).later[0], false);
        assert.match(await page.evaluate(() => window.said.now.at(-1)), /^3 bodies · 2 hidden/);
        await page.locator('#now .cad-bulb[aria-label="Show Body3"]').click();
        assert.deepEqual((await rows('now'))[1], ['Body3', 'true']);
        await page.close();
    });
    test('several bodies and components are selected, and shown or hidden together', async () => {
        const page = await viewerPage();
        await page.evaluate(async (stl) => {
            const { createUnc } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            const open = async () => {
                const design = await createUnc().open(new File([new Uint8Array(stl)], 'box.stl'));
                const [first] = design.components;
                const [body] = first.bodies;
                const named = (...names) => names.map((name) => ({ ...body, name, hidden: name === 'Body3' }));
                first.bodies = named('Body1', 'Body2', 'Body3', 'Body4');
                design.components.push({ ...first, name: 'Lid', bodies: named('Lid1', 'Lid2') }, { ...first, name: 'Pin', bodies: named('Pin1') });
                // One more that comes later, as a hidden body does.
                design.loadHidden = async () => {
                    await new Promise((go) => { window.arrive = go; });
                    const found = { ...body, name: 'Body5', hidden: true };
                    first.bodies.push(found);
                    first.hidden = design.hiddenBodies = [];
                    return [{ component: 0, body: found }];
                };
                first.hidden = design.hiddenBodies = ['Body5'];
                return design;
            };
            mount(document.getElementById('now'), { open });
        }, [...stlBox([10, 20, 30])]);
        const name = (label) => page.locator('#now .cad-name', { hasText: new RegExp(`^${label}(:1)?$`) });
        const bulb = (label) => page.locator('#now .cad-row', { has: page.locator('.cad-name', { hasText: new RegExp(`^${label}(:1)?$`) }) }).locator('.cad-bulb');
        const chosen = () => page.locator('#now .cad-row.is-selected .cad-name').allTextContents();
        const on = async (...labels) => (await Promise.all(labels.map((label) => bulb(label).getAttribute('aria-pressed')))).map((is) => is === 'true');
        const bar = page.locator('#now .cad-chosen');
        await name('Body1').waitFor();

        // A plain click selects one, as ever, and Shift all up to another.
        await name('Body1').click();
        assert.deepEqual(await chosen(), ['Body1']);
        assert.equal(await bar.isVisible(), false);
        await name('Body3').click({ modifiers: ['Shift'] });
        assert.deepEqual(await chosen(), ['Body1', 'Body2', 'Body3']);
        assert.equal(await bar.locator('.cad-chosen-count').textContent(), '3 selected');
        // From the same start, the other way about, and over components.
        await name('Lid').click({ modifiers: ['Shift'] });
        assert.deepEqual(await chosen(), ['Body1', 'Body2', 'Body3', 'Body4', 'Lid:1']);
        assert.equal(await page.evaluate(() => String(getSelection())), '');
        // Ctrl takes one out, and adds one.
        await name('Body2').click({ modifiers: ['ControlOrMeta'] });
        await name('Pin').click({ modifiers: ['ControlOrMeta'] });
        assert.deepEqual(await chosen(), ['Body1', 'Body3', 'Body4', 'Lid:1', 'Pin:1']);
        await picture(page, 'select-several');

        // The switch of one is the switch of all; they stay selected.
        await bulb('Body4').click();
        assert.deepEqual(await on('Body1', 'Body2', 'Body3', 'Body4', 'Lid', 'Pin'), [false, true, false, false, false, false]);
        assert.equal((await chosen()).length, 5);
        await bar.getByRole('button', { name: /^Show/ }).click();
        assert.deepEqual(await on('Body1', 'Body2', 'Body3', 'Body4', 'Lid', 'Pin'), [true, true, true, true, true, true]);
        await bar.getByRole('button', { name: /^Hide/ }).click();
        await page.keyboard.press('v');
        assert.deepEqual(await on('Body1', 'Body3', 'Lid', 'Pin'), [true, true, true, true]);
        // The switch of one that isn't selected is only its own.
        await bulb('Body2').click();
        assert.deepEqual(await on('Body1', 'Body2', 'Body3'), [true, false, true]);

        // One that arrives late can be in a range, and the rest stay as they are.
        await page.evaluate(() => window.arrive());
        await bulb('Body5').waitFor({ state: 'attached' });
        assert.equal((await chosen()).length, 5);
        await name('Body4').click();
        assert.deepEqual(await chosen(), ['Body4']);
        assert.equal(await bar.isVisible(), false);
        await name('Body5').click({ modifiers: ['Shift'] });
        assert.deepEqual(await chosen(), ['Body4', 'Body5']);
        await bar.getByRole('button', { name: /^Show/ }).click();
        assert.deepEqual(await on('Body4', 'Body5'), [true, true]);
        await page.keyboard.press('Escape');
        assert.deepEqual(await chosen(), []);
        // One alone: V hides it, and shows it again.
        await name('Body1').click();
        await page.keyboard.press('v');
        assert.deepEqual(await on('Body1'), [false]);
        await page.keyboard.press('v');
        assert.deepEqual(await on('Body1'), [true]);
        // Ctrl+Z takes those back, one at a time.
        await page.keyboard.press('ControlOrMeta+z');
        assert.deepEqual(await on('Body1'), [false]);
        await page.keyboard.press('ControlOrMeta+z');
        assert.deepEqual(await on('Body1'), [true]);
        // A hidden one is selected by a click like any other, and one that is
        // selected stays so as its own switch hides it.
        await bulb('Body1').click();
        assert.deepEqual(await on('Body1', 'Body2'), [false, false]);
        assert.deepEqual(await chosen(), ['Body1']);
        await name('Body2').click();
        assert.deepEqual(await chosen(), ['Body2']);
        assert.equal(await bar.locator('.cad-chosen-count').textContent(), '1 selected');
        await picture(page, 'select-hidden');
        await bar.getByRole('button', { name: /^Show/ }).click();
        assert.deepEqual(await on('Body1', 'Body2'), [false, true]);
        assert.deepEqual(await chosen(), ['Body2']);
        await name('Body3').click();
        assert.deepEqual(await chosen(), ['Body3']);
        await page.close();
    });
    test('the selected, or all that is shown, is saved as a file, as it is at the marker', async () => {
        const page = await viewerPage();
        // A design whose own export only says what it was given.
        await page.evaluate(async (stl) => {
            const { createUnc } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            const open = async () => {
                const design = await createUnc().open(new File([new Uint8Array(stl)], 'box.stl'));
                const [first] = design.components;
                const [body] = first.bodies;
                const named = (...names) => names.map((name) => ({ ...body, name, hidden: name === 'Body2' }));
                first.bodies = named('Body1', 'Body2');
                design.components.push({ ...first, name: 'Lid', bodies: named('Lid1', 'Lid2') }, { ...first, name: 'Pin', parent: 1, bodies: named('Pin1') });
                design.name = 'Box / with a lid';
                design.timeline = ['One', 'Two', 'Three'].map((name) => ({ name, title: 'Extrude', kind: 'extrude', settings: [], parameters: [] }));
                const early = { ...body, name: 'Early', of: first.bodies[0] };
                design.rollback = async (count) => ({ bodies: count ? [{ component: 0, body: early }] : [], replaces: () => true });
                design.export = async (parts, format, { name, signal, onProgress }) => {
                    onProgress({ done: 0, total: 1 });
                    if (window.slow) await new Promise((_, stop) => { signal.addEventListener('abort', () => { window.stopped = true; stop(signal.reason); }); });
                    if (window.broken) throw new Error('there is nothing to write');
                    const text = JSON.stringify([format, name, parts.map((part) => [part.name, part.bodies.map((one) => one.name)])]);
                    return { blob: new Blob([text]), extension: format, flat: format === 'step' ? parts[0].bodies.slice(0, 1) : [] };
                };
                return design;
            };
            mount(document.getElementById('now'), { open });
        }, [...stlBox([10, 20, 30])]);
        const name = (label) => page.locator('#now .cad-name', { hasText: new RegExp(`^${label}(:1)?$`) });
        const opener = page.locator('#now .cad-tool', { hasText: 'Export' });
        const menu = page.locator('#now [data-cad-export-menu]');
        const note = page.locator('#now .cad-export-note');
        const saved = async (press) => {
            const [download] = await Promise.all([page.waitForEvent('download'), press()]);
            return [download.suggestedFilename(), JSON.parse(await readFile(await download.path(), 'utf8'))];
        };
        const fromMenu = (label) => saved(async () => { await opener.click(); await menu.getByRole('menuitem', { name: label }).click(); });
        // Components start closed.
        await name('Lid').waitFor();
        await page.locator('#now .cad-row', { has: page.locator('.cad-name', { hasText: /^Lid(:1)?$/ }) }).locator('.cad-caret').click();
        await name('Lid2').waitFor();

        // Nothing selected: all that is shown.
        await opener.click();
        assert.equal(await menu.locator('.cad-menu-title').textContent(), 'All shown: 4 bodies');
        await picture(page, 'export');
        await page.keyboard.press('Escape');
        const [file, given] = await fromMenu('STEP');
        assert.equal(file, 'Box _ with a lid.step');
        assert.deepEqual(given, ['step', 'Box / with a lid', [['Box / with a lid', ['Body1']], ['Lid', ['Lid1', 'Lid2']], ['Pin', ['Pin1']]]]);
        assert.match(await note.textContent(), /^Saved 4 bodies as STEP\. 1 of them has flat faces only/);
        // One body, and a component with the one inside it.
        await name('Lid2').click();
        await opener.click();
        assert.equal(await menu.locator('.cad-menu-title').textContent(), 'Selected: 1 body');
        await page.keyboard.press('Escape');
        assert.deepEqual(await fromMenu('STL'), ['Lid2.stl', ['stl', 'Lid2', [['Lid', ['Lid2']]]]]);
        await name('Lid').click();
        assert.deepEqual((await fromMenu('3MF'))[1][2], [['Lid', ['Lid1', 'Lid2']], ['Pin', ['Pin1']]]);
        // Several, from the bar under the list; one that is hidden too.
        await name('Body1').click();
        await name('Body2').click({ modifiers: ['Shift'] });
        const bar = page.locator('#now .cad-chosen');
        await bar.getByRole('button', { name: 'Save the selected as a file' }).click();
        await picture(page, 'export-several');
        assert.deepEqual((await saved(() => bar.getByRole('button', { name: /3D printing/ }).first().click()))[1][2], [['Box / with a lid', ['Body1', 'Body2']]]);

        // Rolled back, the body as it was then; one that isn't there yet can't be.
        await page.locator('#now .cad-play-button').nth(1).click();
        await page.locator('#now .cad-row.is-rolled').first().waitFor();
        await name('Body1').click();
        assert.deepEqual(await fromMenu('STEP'), ['Early (step 2).step', ['step', 'Early', [['Box / with a lid', ['Early']]]]]);
        await name('Lid1').click();
        await opener.click();
        await menu.getByRole('menuitem', { name: 'STL' }).click();
        assert.match(await note.textContent(), /isn't there yet at this step/);
        await note.locator('button').click();
        assert.equal(await note.isVisible(), false);

        // One that takes a while can be stopped, and one that fails says why.
        await name('Body1').click();
        await page.evaluate(() => { window.slow = true; });
        await opener.click();
        await menu.getByRole('menuitem', { name: 'STEP' }).click();
        assert.match(await note.textContent(), /^Making the STEP file/);
        await note.locator('button').click();
        assert.equal(await note.isVisible(), false);
        assert.equal(await page.evaluate(() => window.stopped), true);
        await page.evaluate(() => { window.slow = false; window.broken = true; });
        await opener.click();
        await menu.getByRole('menuitem', { name: 'STEP' }).click();
        assert.match(await note.textContent(), /^Couldn't export: there is nothing to write\./);
        await page.close();
    });
    test('designs it refers to but does not draw are a closed folder', async () => {
        const page = await viewerPage();
        const names = Array.from({ length: 17 }, (_, k) => `Socket head cap screw with a long name, M3 x ${k + 6}`);
        await page.evaluate(async ({ stl, names: references }) => {
            const { createUnc } = await import('@arcaege/unc');
            const { mount } = await import('/viewer/src/index.js');
            const open = async () => ({ ...await createUnc().open(new File([new Uint8Array(stl)], 'box.stl')), references });
            mount(document.getElementById('now'), { open });
        }, { stl: [...stlBox([10, 20, 30])], names });
        const row = page.locator('#now .cad-row', { hasText: 'References, not drawn' });
        await row.waitFor();
        assert.equal(await row.locator('.cad-count').textContent(), '17');
        assert.equal(await page.getByText(names[0]).isVisible(), false);
        await page.getByRole('button', { name: 'Expand References, not drawn' }).click();
        assert.equal(await page.getByText(names[0]).isVisible(), true);
        assert.equal(await page.getByText(names[16]).count(), 1);
        await picture(page, 'references');
        await page.close();
    });
    test('the viewer on a phone', async () => {
        const page = await visit(home, { viewport: { width: 390, height: 844 } });
        await page.setInputFiles('#files', file('box.stl', stlBox([10, 20, 30])));
        await drawn(page);
        await picture(page, 'viewer-phone');
        await page.context().close();
    });
});

describe('the viewer', () => {
    test('a bar shows how far an opening is, until it is drawn or fails', async () => {
        const page = await viewerPage();
        // Two openings that go on when the test says.
        const waits = await page.evaluate(async () => {
            const { mount } = await import('/viewer/src/index.js');
            window.openings = {};
            for (const id of ['now', 'later']) {
                mount(document.getElementById(id), { starting: 'Opening…', open: ({ onProgress }) => new Promise((resolve, reject) => { window.openings[id] = { onProgress, resolve, reject }; }) });
            }
            return getComputedStyle(document.querySelector('#now .cad-progress')).opacity;
        });
        assert.equal(waits, '0');
        const state = () => page.evaluate(() => {
            const bar = document.querySelector('#now .cad-progress');
            return { text: document.querySelector('#now .cad-status-text').textContent, now: bar.getAttribute('aria-valuenow'), unknown: bar.classList.contains('is-unknown'), aloud: document.querySelector('#now .cad-progress-aloud').textContent };
        });
        const tell = (event) => page.evaluate((event) => window.openings.now.onProgress(event), event);
        assert.deepEqual(await state(), { text: 'Opening…', now: null, unknown: true, aloud: 'Opening…' });
        await page.waitForFunction(() => getComputedStyle(document.querySelector('#now .cad-progress')).opacity === '1');
        await tell({ stage: 'asking', name: 'Lamp' });
        assert.deepEqual(await state(), { text: 'Reading Lamp…', now: null, unknown: true, aloud: 'Reading Lamp…' });
        await tell({ stage: 'reading', share: 0.2 });
        await tell({ stage: 'reading', share: 0.42 });
        await tell({ stage: 'reading', share: 0.3 });
        // Only the step's start is read out.
        assert.deepEqual(await state(), { text: 'Reading the design… 42%', now: '42', unknown: false, aloud: 'Reading the design… 20%' });
        assert.equal(await page.getByRole('progressbar', { name: 'Reading the design… 42%' }).count(), 1);
        assert.equal(await page.locator('#now .cad-status-text.is-busy').count(), 1);
        await picture(page, 'opening');

        await page.evaluate(() => window.openings.now.reject(new Error('it is broken')));
        await page.locator('#now .cad-status-text', { hasText: "Couldn't preview this file: it is broken." }).waitFor();
        assert.equal(await page.locator('#now .cad-progress').isVisible(), false);

        await page.evaluate(async (stl) => {
            const { createUnc } = await import('@arcaege/unc');
            window.openings.later.resolve(await createUnc().open(new File([new Uint8Array(stl)], 'box.stl')));
        }, [...stlBox([10, 20, 30])]);
        await page.locator('#later .cad-stage > canvas').waitFor();
        assert.equal(await page.locator('#later .cad-status').isVisible(), false);
        assert.equal(await page.locator('#later .cad-progress').isVisible(), false);
        await page.close();
    });
    test('the parts that are ready are drawn while the rest is read', async () => {
        const page = await viewerPage();
        await page.evaluate(async (stl) => {
            const { mount } = await import('/viewer/src/index.js');
            const { createUnc } = await import('@arcaege/unc');
            window.design = await createUnc().open(new File([new Uint8Array(stl)], 'box.stl'));
            mount(document.getElementById('now'), { open: (options) => new Promise((resolve) => { window.opening = { ...options, resolve }; }) });
            window.opening.onProgress({ stage: 'meshing', name: 'box', done: 1, total: 9, share: 0.3 });
        }, [...stlBox([10, 20, 30])]);
        assert.equal(await page.locator('#now .cad-early').count(), 0);
        await page.evaluate(() => window.opening.onBodies(window.design.components[0].bodies, { upAxis: 'z' }));
        const early = page.locator('#now .cad-early canvas');
        await early.waitFor();
        assert.equal(await page.locator('#now .cad-status-text').isVisible(), true);
        const [box, bar] = [await early.boundingBox(), await page.locator('#now .cad-progress').boundingBox()];
        assert.ok(bar.y > box.y + box.height * 0.7, 'the bar is under the parts');
        // Something is drawn in the middle, in a body's own colour.
        const middle = await early.screenshot();
        assert.ok(middle.length > 2000);
        await picture(page, 'early');
        await page.mouse.move(box.x + 200, box.y + 100);
        await page.mouse.down();
        await page.mouse.move(box.x + 300, box.y + 120, { steps: 4 });
        await page.mouse.up();
        await page.evaluate(() => window.opening.resolve(window.design));
        await page.locator('#now .cad-stage > canvas').waitFor();
        assert.equal(await page.locator('#now .cad-early').count(), 0);
        assert.equal(await page.locator('#now .cad-status').isVisible(), false);
        assert.equal(await page.locator('#now .is-early').count(), 0);
        await page.close();
    });
    test('measuring, properties, section, overhang and exploded view', async () => {
        const page = await visit();
        await page.setInputFiles('#files', file('box.step', stepBox([10, 20, 30])));
        await drawn(page);
        const stage = await page.locator('.cad-stage > canvas').boundingBox();
        await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2);
        await page.locator('[data-cad-measure-panel]').waitFor();
        await picture(page, 'measuring');
        // V hides the body clicked in the view, which stays chosen, and shows
        // it again.
        await page.keyboard.press('v');
        const clicked = page.locator('.cad-row.is-selected .cad-bulb');
        assert.equal(await clicked.getAttribute('aria-pressed'), 'false');
        await page.locator('[data-cad-measure-panel]').waitFor({ state: 'hidden' });
        await page.keyboard.press('v');
        assert.equal(await clicked.getAttribute('aria-pressed'), 'true');
        await page.keyboard.press('Escape');
        await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2);
        await page.locator('[data-cad-measure-panel]').waitFor();
        await page.locator('.cad-info').first().click();
        const properties = page.locator('[data-cad-dialog]');
        await properties.waitFor();
        assert.match(await properties.textContent(), /6,000\.00 mm³/);
        assert.match(await properties.textContent(), /10\.0 × 20\.0 × 30\.0 mm/);
        // The face that is still selected is what it cuts along.
        const section = page.locator('[data-cad-section-panel]');
        await page.keyboard.press('s');
        await section.getByText('On the selected face').waitFor();
        await page.keyboard.press('s');
        await section.waitFor({ state: 'hidden' });
        await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2);
        await page.getByRole('button', { name: 'Cut the model open along this face' }).click();
        await section.getByText('On the selected face').waitFor();
        await section.getByRole('slider').fill('400');
        await section.getByText(/from the selected face/).waitFor();
        await page.waitForTimeout(300);
        await picture(page, 'section-face');
        // The cut is hatched: along a line across it, light and dark take turns.
        const turns = await page.evaluate(async () => {
            const canvas = document.querySelector('.cad-stage > canvas');
            document.querySelector('[data-cad-section-panel] [title="Keep the other side"]').click();
            document.querySelector('[data-cad-section-panel] [title="Keep the other side"]').click();
            const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d');
            // (A frame's picture is only there to copy until the page is drawn.)
            await new Promise((done) => { requestAnimationFrame(() => { copy.drawImage(canvas, 0, 0); done(); }); });
            const row = copy.getImageData(canvas.width * 0.46, canvas.height / 2, canvas.width * 0.08, 1).data;
            const bright = Array.from({ length: row.length / 4 }, (_, k) => row[k * 4] + row[k * 4 + 1] + row[k * 4 + 2]);
            const middle = (Math.min(...bright) + Math.max(...bright)) / 2;
            return { crossings: bright.filter((v, k) => k && (v > middle) !== (bright[k - 1] > middle)).length, spread: Math.max(...bright) - Math.min(...bright) };
        });
        assert.ok(turns.crossings >= 4 && turns.spread > 60, `no hatching: ${JSON.stringify(turns)}`);
        await page.keyboard.press('o');
        await page.locator('[data-cad-overhang-panel]').waitFor();
        await picture(page, 'section-overhang');
        for (const [axis, said] of [['X', 'X ='], ['Y', 'Y ='], ['Z', 'Z =']]) {
            await section.getByRole('button', { name: axis, exact: true }).click();
            await section.getByText(said).waitFor();
        }
        assert.deepEqual(page.wrong, []);
        await page.context().close();
    });
});
