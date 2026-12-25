# Using the viewer

`@arcaege/caca` puts a CAD viewer in an element of your page. It needs `@arcaege/unc` and `three` beside it, and its stylesheet, `@arcaege/caca/viewer.css`.

## One design

```js
import { FUSION, mount } from '@arcaege/caca';

const viewer = mount(element, {
    app: FUSION,
    open: (options) => unc.open(url, options),
});
viewer.destroy();
```

`element` should be empty. The viewer fills its width and is 440px high, unless your stylesheet gives `.cad-stage` another height.

| Option | |
| --- | --- |
| `open(options)` | gives the design, a promise of what `unc.open` answers. Pass `options` on: they hold `signal`, `onProgress` and `onBodies` |
| `app` | what to say about the program it comes from. `kindOf(name).app` picks one by file name; `programs.js` lists what one holds, so you can write your own |
| `icons` | your own icons, see [theming.md](theming.md) |
| `fullPage` | `false` leaves out the full-page button, for a viewer that is the page already. Its keys then work wherever the pointer is |
| `starting` | the first thing it says, "Downloading…" unless you change it |
| `onSummary(text)` | told what the design holds ("3 bodies · 12 timeline steps"), for a line of your own |

`destroy()` stops everything and empties the element. Call it before showing another design: browsers allow a page only a few 3D views.

A double click on a body in the 3D view picks it up to move, and the browser opens what it is in and scrolls to it. With the timeline rolled back it shows the body that one ends up as. In an assembly a part moves only as its joints allow, and stops where a joint's limits are reached, as unc 0.1.18 and later give them. A line under the toolbar says why when a part can't move, or when its joint isn't followed.

In the browser, Shift with a click selects every body and component from the last one clicked to this one, and Ctrl (or Cmd) with a click adds one or takes it out. The switch of any of them, the buttons under the list or V then show or hide them all.

Export, in the toolbar and under several selected, saves bodies as STEP, 3MF or STL: those selected (a component stands for what is shown in it), or all that is shown when nothing is. Rolled back, it saves them as they are at the marker. Parts that were dragged or exploded are saved where the design has them. The button is there when the design has `export()`, which unc 0.1.9 and later give every design with bodies.

The keys S, O, E, I, V and F (section, overhang, exploded, isolate, show or hide the selected, full page) work while the pointer is over the viewer. The viewer hears them before the page does.

### Turning the view

Dragging turns the design about its own up axis and about the screen's horizontal, over the top and on until it is upside down. The right button, or Shift, Ctrl or Cmd with a drag, moves it, and the wheel zooms.

With Alt (Option on a Mac) held it turns freely, about the screen's own axes, as a SpaceMouse turns it. Going round in small circles rolls it. Pressing Alt in the middle of a drag works too, and the drag then stays free until the button is let go. The next drag without Alt takes the tilt out again, a little at a time, to the nearer of upright and upside down. Dragging the view cube does the same as dragging the design. A press on one of its sides, Fit and the home view stand the design up, while its arrows leave it upside down.

All of this goes for circuit boards in 3D too. Some Linux desktops move the whole window when Alt is held and it is dragged: there, press Alt once the drag has begun.

### Playing the history

The play button goes through the timeline a step at a time, and a right click on it (or a long press) sets how fast, from 0.5× to 32×. Up to 4× every step is shown, and one that takes long to work out is waited for. Faster than that, steps are passed over where showing them all would hold it up. It always ends on the last one.

### SpaceMouse

A 3Dconnexion SpaceMouse that is plugged in moves the 3D view, of designs and of circuit boards. There is nothing to press or set, but for one question that Chromium asks on a Mac. The mouse, touch and keys go on working beside it. All the viewers on a page share one SpaceMouse, which moves the one last pointed at, and only while the page is in front.

It depends on the browser:

| | Works in |
| --- | --- |
| Chrome, Edge and others built on Chromium | Windows and a Mac. On a Mac 3DxWare, 3Dconnexion's driver, keeps the device from the browser, so the viewer goes through 3DxWare, and the browser asks first whether the page may reach other apps on the device. On Linux it depends on whether the system counts the device as a joystick, which most don't |
| Safari | a Mac with 3DxWare 10 running |
| Firefox | nowhere by itself: it doesn't list a SpaceMouse, and asks before a page may reach 3DxWare |

The viewer looks for 3DxWare when it opens something in 3D, so that is when the question comes, on any page with the viewer in it. After a no it isn't asked again: it can be changed in the browser's settings for the site, under "Apps on device". Firefox goes through 3DxWare only where someone has already allowed the page to.

The rest is for a SpaceMouse the browser lists itself.

Chromium only shows a page the device once it is used on purpose, so the first push has to go past halfway, or be a button. Then pushing the cap sideways or lifting it moves the model, pulling it zooms in, and twisting or tilting it turns the model the same way about the screen's own axes, over the top and sideways too. A view it tilted is levelled again, a little at a time, once the mouse or the view cube turns it. The Fit button (the second) shows the whole model. How fast and how smooth it is are numbers in `viewer/src/spacemouse/feel.js`. Through 3DxWare, the speeds, directions and buttons are what is set there, and so is whether the view stays level.

If your page has a Content-Security-Policy, 3DxWare needs `connect-src https://127.51.68.120:* wss://127.51.68.120:*`. In a frame, the page around it has to allow `gamepad` and `loopback-network`.

### While it opens

The viewer says what is happening, with a bar under it if that takes more than a moment. Both come from the events your `open` passes to `onProgress`, which are unc's:

- An event's `share`, from 0 to 1, is how far the whole opening is. Once one has come the bar goes by nothing else, and never goes back.
- Without it the bar goes by `received` or `done` out of `total`, and starts again with each step.
- With none of these it moves without saying how far it is.

The bodies your `open` passes to `onBodies` (unc does so for a big STEP file) are drawn as they come, over the bar. They can be turned but no more until the whole design is there, which is then seen from the same side.

`progressText(event)` gives the words by themselves. To show the same line and bar elsewhere on your page, as caca's start page does for a download:

```js
import { progressLine } from '@arcaege/caca';

const line = progressLine(paragraph); // inside a .cad-root; the bar goes right after it
line.work('Downloading…');            // begun, with no telling how far it is
line.follow(event);                   // one of unc's events
line.say('');                         // over: only the text, if any, and no bar
```

Screen readers are told of each new step, not of every change to the line.

### Designs that load in parts

A design from a server can leave some of itself for later. The viewer handles these when they are there:

- `timeline: null` with `loadTimeline()`: asked for as the design opens, or when someone clicks, with `timelineOnClick` in `app`. Such a timeline has no play button, since each step would be a request. Elsewhere a right click on the play button sets how fast it plays, kept in local storage as `cad-play-speed`
- `loadSketches()`: a Sketches folder that fills in when they come
- `loadHidden()`: bodies that were hidden when the file was saved, worked out in the background once the design is drawn. They join the list switched off, or are shown if there is nothing else to see. unc gives Fusion designs this

A component with `off: true` was hidden when the file was saved. It starts switched off, unless nothing else would be left to see.

atlantis's Onshape plugin does the first two.

## Several files

```js
import { mountFiles } from '@arcaege/caca';

const list = mountFiles(element, await unc.open('project.zip'), options);
line.textContent = list.summary;
```

It takes any of unc's collections and passes `options` to the viewer. `previewEntry(element, entry, options)` shows one entry by itself: a design, text, a picture (SVG and Krita too), or sound and video in the browser's own player. If your page has a Content-Security-Policy, it needs `img-src blob: data:` and `media-src blob:`. A file of any other kind is shown if it turns out to be text (`isText(entry)` says so ahead). Text is shown as it is. To show some of it another way, pass `renderText(entry, text, entries)`, which gives an element to put in its place, or null. `{ element, summary }` also says what goes beside its name, in place of how many lines it has. Text longer than 512 KB isn't passed, but for a CSV or TSV, which can be up to 200 MB, so draw only part of a long one at a time. caca's own site lays out Markdown and tables and colours code this way, in `site/src/text.js`.

KiCad boards and schematics, Gerber and drill files and interactive BOMs open in a viewer of their own, which `mountFiles` and `previewEntry` load when they are needed. A board opens with its schematic, and a Gerber file with the other layers of its set. `previewEntry` takes the files an entry came with as a fourth argument, to look for those in. With no design suggested, `mountFiles` starts on the circuit board if there is one; `boardOf(entries)` says which that is. An ending other programs use too (`.sch`, `.gbr`, `.html`) is looked at first, and shown as text if it isn't a board. Top and Bottom each show their own side's copper and silkscreen. The edge over an interactive BOM's table sets how tall the table is. The keys are M (measure) and F (full page).

In 3D, a KiCad board's parts are drawn from the STEP or VRML models it names, out of the files it came with. Pass `partModels: { open, library, credit }` for the rest: `open(bytes, name, { signal })` gives what `unc.open` does, for models kept inside the board's file; `library({ name, version }, signal)` gives the bytes of a model that comes with KiCad, such as `Resistor_SMD.3dshapes/R_0603_1608Metric.step`, or null; and `credit` is a line to show when any of those is drawn. A part with no model to be found is a box from its outline.

The reader runs in a module worker from the package's own folder, so a content security policy needs `worker-src 'self'`.

Pass `keyFiles: { notes: 30 }` for a search box over the list, and two tabs. Key files has the readme, designs, boards, Gerbers, parts lists, drawings and firmware in groups, and All files has the folders. With ten files or fewer it starts on All files. The search looks through the names and folders of all files, whichever tab is open, and Enter opens the first one found. `notes` is how many Markdown files to look through for links to Onshape designs, which are listed with the 3D files and open in a new tab. Leave `keyFiles` out for the folders alone.

An entry's `size` can be `null` if you don't know it, and `bytes()` can download the file: it is only called when someone opens it, or something that needs it, and for the Markdown files that `notes` allows. caca's own site lists git repos this way. An entry can also have `blob()`, which gives a file that is on the computer: a long video then plays without being read into memory.

A zip among the entries that unc didn't open with the rest is listed as a closed folder. Clicking it calls its `open()`, shows how far that is, and puts its files in the list, the search and the key files. A design can then use them for its linked parts. The `summary` changes with that, so read it again when `onFiles({ count, summary })`, another option, is called. `isArchive(entry)` says whether an entry is such a zip.

`canPreview(entry)` and `kindOf(name)` say whether there is anything to show. A zip that isn't open has no preview.

## With no bundler

Serve the package's folder and unc's `src`, and add an import map:

```html
<link rel="stylesheet" href="/static/caca/viewer.css">
<script type="importmap">
{ "imports": {
    "@arcaege/caca": "/static/caca/src/index.js",
    "@arcaege/unc": "/static/unc/index.js",
    "@arcaege/unc/kit": "/static/unc/kit.js",
    "fzstd": "https://cdn.jsdelivr.net/npm/fzstd@0.1.1/esm/index.mjs",
    "three": "https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/"
} }
</script>
```
