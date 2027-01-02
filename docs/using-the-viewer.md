# Using the viewer

`@arcaege/caca` puts a CAD viewer in an element of your page. It needs `@arcaege/unc` (0.2.5 or newer) and `three` beside it, and its stylesheet, `@arcaege/caca/viewer.css`.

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
| `shortcutsButton` | a button of your page's that opens the [list of keyboard shortcuts](#keyboard-shortcuts), in place of the one in the toolbar. The viewer shows it, and hides it again when it is destroyed or shows a file that has none |
| `starting` | the first thing it says, "Downloading…" unless you change it |
| `onSummary(text)` | told what the design holds ("3 bodies · 12 timeline steps"), for a line of your own |

`destroy()` stops everything and empties the element. Call it before showing another design: browsers allow a page only a few 3D views.

What a click in the 3D view would select lights up under the pointer, a little lighter and with a thin white outline: a face, an edge or its end to measure, the part in the gap check, or what a section would be cut along. A round face is one surface all the way round, also where the file has it as two halves or, as an STL does, as flat strips. So is a round edge, whatever pieces it comes in. Once clicked it keeps that shape, in the colour of what is measured. Nothing lights up where a click would change nothing, while the view moves, or under a finger. A body or component lights up from its name in the browser as well, and one that is hidden shows its outline.

A double click on a body in the 3D view picks it up to move, and the browser opens what it is in and scrolls to it. With the timeline rolled back it shows the body that one ends up as. In an assembly a part moves only as its joints allow, and stops where a joint's limits are reached, as unc 0.1.18 and later give them. A line under the toolbar says why when a part can't move, or when its joint isn't followed.

The browser's right edge drags to another width, kept in `localStorage` (`caca-browser-width`) for the next design. A double click on it puts it back.

In the browser, Shift with a click selects every body and component from the last one clicked to this one, and Ctrl (or Cmd) with a click adds one or takes it out. The switch of any of them, the buttons under the list or V then show or hide them all. V also hides the body a face, edge or point was last clicked on in the 3D view, and shows it again.

Export, in the toolbar and under several selected, saves bodies as STEP, IGES, Parasolid, SolidWorks, Fusion, FreeCAD, Rhino, SolidCraft, OpenUSD, 3MF or STL (all but the last two need unc 0.2.0): those selected (a component stands for what is shown in it), or all that is shown when nothing is. Rolled back, it saves them as they are at the marker. Parts that were dragged or exploded are saved where the design has them. The button is there when the design has `export()`, which unc 0.1.9 and later give every design with bodies.

The keys G, S, O, E, I, V, F and Shift+F (tolerances, section, overhangs, exploded, isolate, show or hide the selected, fit, full page) work while the pointer is over the viewer. The viewer hears them before the page does. So do Ctrl (or Cmd) with A, which selects every body that is shown, Ctrl+Z, which takes back the last thing done: a move of a part, Reset, or something hidden or shown, with V, its switch or the buttons under the list. What was hidden in one go comes back in one go. Ctrl+Shift+Z or Ctrl+Y does it again. Isolating isn't among these: I does that, and undoes it. H shows and hides the labels while the tolerances are shown. The keys work too while the keyboard is in the viewer, and Esc closes or lets go of one thing at a time, and then leaves full page, wherever the pointer is.

### Tolerances

G, or Tolerances under Inspect, shows how far apart the parts are where they face each other. Every body that is shown is checked against those around it, and what is close is coloured, with labels in millimetres where it is tightest:

| | |
| --- | --- |
| red | they overlap: the label is less than 0, for how deep |
| blue | they touch (under 0.005 mm either way), with no label. A curve that touches in a point or along a line has it there |
| yellow | under 0.1 mm |
| green | 0.1 mm to under 0.3 mm |
| purple | 0.3 mm to under 0.5 mm |
| the part's own colour | 0.5 mm and more |

Clicks in the view or in the browser choose what to look at, and a second click on a part lets it go:

- One part: only its gaps to all around it.
- Two: only those two, brought closer, with a label at each side they face each other however far apart they are. A round side, such as a shaft in its hole, has its tightest and its widest where it is off its middle.
- More: only those, up to 5 mm apart.

Labels in the panel, or H, hides the labels and leaves the colours, and shows them again. Hidden, they stay so until the viewer is closed.

A component counts as one part, with all that is in it. Shift in the browser takes a range. What is selected already, or measured on two parts, is what it starts with. A click beside the parts or Esc goes back to all of them, and Esc once more ends it.

A big assembly fills in as it is measured, and only has as many labels as there is room for: those that overlap most and then the tightest, and more of them from closer by. Its colours are drawn a little coarser at their edges than two parts' by themselves. A section (S) shows the same colours on what it leaves. The exploded view is switched off for it, and moved parts are measured where they are. The panel has a list of what was found for screen readers.

This is the gap as it is drawn in the file: it knows nothing of the tolerances on a drawing, or of what a printer adds. Flat and round faces are exact, and with unc 0.3.0 they are drawn within about 0.01 mm, so that a gap can be seen up close too. (A design of millions of triangles may have too many for that.) Freeform curves, and everything round in a file of flat pieces such as an STL, are as exact as the triangles they are drawn with. It needs unc 0.2.5, and isn't offered without. It is measured in module workers from unc's folder, so a content security policy needs `worker-src 'self'`; without, the page does it itself.

### Turning the view

Dragging turns the design around the point under the pointer, which stays there, as in Onshape. A drag that starts past the design turns it around the middle of what is shown, or, up close, of the part of it in view. The view cube does too. The view doesn't jump when a new point is chosen. To turn something around a point, start the drag on it.

It turns about its own up axis and the screen's horizontal, over the top and on until it is upside down. The right button, or Ctrl or Cmd with a drag, moves it, and the wheel zooms, 8% a step. So does a drag with the middle button.

With Alt (Option on a Mac) held it turns freely, about the screen's own axes, as a SpaceMouse turns it. Going round in small circles rolls it. Pressing Alt in the middle of a drag works too, and the drag then stays free until the button is let go. The next drag without Alt takes the tilt out again, a little at a time, to the nearer of upright and upside down. Dragging the view cube does the same as dragging the design. A press on one of its sides and the home view stand the design up, while its arrows leave it upside down.

A drag with Shift selects bodies with a box. Dragged to the right, the box has a solid line and takes the bodies that are all inside it. Dragged to the left, it has a dotted line and takes each body it touches. Bodies behind others count, and those that are hidden or cut away don't. What it would take lights up on the way, and Esc gives it up. With nothing in it, nothing is selected. While Tolerances is open it picks the bodies to check. In a board in 3D, Shift with a drag still moves the view.

Several bodies that are selected, here or in the browser, are lit up in the view.

The buttons round the view cube work as Onshape's do. The four arrows turn the view and the two bent ones roll it, by 15° at a press, by 90° with Shift and by 5° with Ctrl (or Cmd). Presses add up. In a rolled view, or straight from above, the arrows go to what is on their side of the screen, and the next drag levels it, as after a free turn.

Fit, or F, zooms and moves the view until what is selected fills it, or all that is shown where nothing is, and leaves it turned as it was. It eases there, unless the system asks for less motion. A face, edge or point that was clicked stands for its body, as with V. The design goes in the middle of what the browser leaves free. The home button of the view cube turns and moves back to the first view of all of it, as smoothly.

The arrow keys take the view round the design for as long as they are held, the way the arrows at the view cube do: Right goes round to its right side. Two at once go slantwise, and Shift goes three times as fast. They stay with what moves by them when it has the keyboard: the timeline's marker, a slider, or a file in the list.

All of this goes for circuit boards in 3D too. Some Linux desktops move the whole window when Alt is held and it is dragged: there, press Alt once the drag has begun.

### Playing the history

The play button goes through the timeline a step at a time, and a right click on it (or a long press) sets how fast, from 0.5× to 32×. Up to 4× every step is shown, and one that takes long to work out is waited for. Faster than that, steps are passed over where showing them all would hold it up. It always ends on the last one.

Once the marker was clicked, or Tab has reached it, ← and → go a step back or on, and Home and End to either end.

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

Chromium only shows a page the device once it is used on purpose, so the first push has to go past halfway, or be a button. Then pushing the cap sideways or lifting it moves the model, pulling it zooms in, and twisting or tilting it turns the model the same way about the screen's own axes and the middle of the view, over the top and sideways too. A view it tilted is levelled again, a little at a time, once the mouse or the view cube turns it. The Fit button (the second) fits the view as F does. How fast and how smooth it is are numbers in `viewer/src/spacemouse/feel.js`. Through 3DxWare, the speeds, directions and buttons are what is set there, and so is whether the view stays level.

If your page has a Content-Security-Policy, 3DxWare needs `connect-src https://127.51.68.120:* wss://127.51.68.120:*`. In a frame, the page around it has to allow `gamepad` and `loopback-network`.

### While it opens

The viewer says what is happening, with a bar under it if that takes more than a moment. Both come from the events your `open` passes to `onProgress`, which are unc's:

- An event's `share`, from 0 to 1, is how far the whole opening is. Once one has come the bar goes by nothing else, and never goes back.
- Without it the bar goes by `received` or `done` out of `total`, and starts again with each step.
- With none of these it moves without saying how far it is.

The bodies your `open` passes to `onBodies` (unc does so for a big STEP file or CATIA part) are drawn as they come, over the bar. They can be turned but no more until the whole design is there, which is then seen from the same side.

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

KiCad boards and schematics, Gerber and drill files and interactive BOMs open in a viewer of their own, which `mountFiles` and `previewEntry` load when they are needed. A board opens with its schematic, and a Gerber file with the other layers of its set. `previewEntry` takes the files an entry came with as a fourth argument, to look for those in. With no design suggested, `mountFiles` starts on the circuit board if there is one; `boardOf(entries)` says which that is. An ending other programs use too (`.sch`, `.gbr`, `.html`) is looked at first, and shown as text if it isn't a board.

A board is shown as KiCad's own editor shows it. Every layer shows, the inner ones and the back too, and the active one is on top. A click on a layer's name makes it the active one, and its bulb hides it. Top and Bottom turn the board over and bring that side's copper to the top. Under the lists are:

- **Zones**: how solid the filled areas are. It starts at 60%, as in KiCad
- **Inactive**: whether the other layers are drawn as they are, dimmed or hidden. Dimmed or hidden, they can't be clicked
- **Selection filter**: what a click can pick. Only the kinds of things the board has are listed. A right click on one leaves only that one on. When a click finds nothing but what the filter keeps out, those boxes flash

Behind the board are KiCad's grid and the page it is on, with the frame and the title block: the project's own drawing sheet where it names one and that came along, or else KiCad's. Fit goes by the board, so zoom out to see the page. The grid's size is under Inactive, in KiCad's steps, and starts at 0.5 mm (50 mil in a schematic). Dots that would be under 10 pixels apart are ten times as far apart, and every tenth is bigger. The Grid button turns it off. Both are kept in `localStorage` (`caca-board-grid`), for boards and schematics apart.

Where things overlap, a click picks the smallest. An interactive BOM shows one side at a time, as its own page does. The edge over its table sets how tall the table is. The right edge of the lists drags as the browser's does, with one width (`caca-board-side-width`) for the board, its 3D view and its schematic.

A schematic's sheets are a tree, each under the one it is placed on. The arrow beside a sheet folds away what is under it, and going to a sheet inside opens it again.

The left, the middle and the right button all drag the view, and the wheel zooms, or with Shift moves it sideways. Shift with a right click still opens the browser's menu. These keys work while the pointer is over the viewer. But for the last three rows they are KiCad's own:

| Key | Board | Schematic |
| --- | --- | --- |
| H | the next of Normal, Dim and Hide for the inactive layers | |
| Page Up, Page Down | the top copper, the bottom copper | the sheet before, the sheet after |
| + and - | the next and the last copper layer that is shown | |
| V | between the top and the bottom copper | |
| Alt+Up, Alt+Backspace | | the sheet this one is on |
| N, Shift+N | the next grid size, the last one | the same |
| Home | the same as F | the same |
| Ctrl+Home | the same as Home | fit what is drawn, without the page |
| F1, F2 | zoom in, zoom out | the same |
| F4 | put what is under the pointer in the middle | the same |
| Shift and an arrow | move the view | the same |
| `` ` `` and ~ | light up the net under the pointer, and let it go | the same |
| Ctrl+Shift+M | measure | the same |
| Alt+3 | the board in 3D, and back | |
| M | measure. (In KiCad it moves things) | the same |
| F | fit the view. (In KiCad it flips things) | the same |
| Shift+F | full page | the same |
| Esc | let go of what is selected or measured, then leave full page | the same |

In 3D, F fits the selected part or the whole board without turning it, Home goes back to the first view, the arrows turn the view, faster with Shift, V hides the selected part and shows it again, Ctrl+Z takes that back, Ctrl+Shift+Z or Ctrl+Y does it again. An interactive BOM and Gerbers have the board's keys as far as they have what those are for, so a BOM has no M, and its Page Up, Page Down and V change sides.

In 3D, a KiCad board's parts are drawn from the STEP or VRML models it names, out of the files it came with. Pass `partModels: { open, library, credit }` for the rest: `open(bytes, name, { signal })` gives what `unc.open` does, for models kept inside the board's file; `library({ name, version }, signal)` gives the bytes of a model that comes with KiCad, such as `Resistor_SMD.3dshapes/R_0603_1608Metric.step`, or null; and `credit` is a line to show when any of those is drawn. A part with no model to be found is a box from its outline.

The reader runs in a module worker from the package's own folder, so a content security policy needs `worker-src 'self'`.

Pass `keyFiles: { notes: 30 }` for a search box over the list, and two tabs. Key files has the readme, designs, boards, Gerbers, parts lists, drawings and firmware in groups, and All files has the folders. With ten files or fewer it starts on All files. The search looks through the names and folders of all files, whichever tab is open, and Enter opens the first one found. `notes` is how many Markdown files to look through for links to Onshape designs, which are listed with the 3D files and open in a new tab. Leave `keyFiles` out for the folders alone.

An entry's `size` can be `null` if you don't know it, and `bytes()` can download the file: it is only called when someone opens it, or something that needs it, and for the Markdown files that `notes` allows. caca's own site lists git repos this way. An entry can also have `blob()`, which gives a file that is on the computer: a long video then plays without being read into memory.

A zip among the entries that unc didn't open with the rest is listed as a closed folder. Clicking it calls its `open()`, shows how far that is, and puts its files in the list, the search and the key files. A design can then use them for its linked parts. The `summary` changes with that, so read it again when `onFiles({ count, summary })`, another option, is called. `isArchive(entry)` says whether an entry is such a zip.

`canPreview(entry)` and `kindOf(name)` say whether there is anything to show. A zip that isn't open has no preview.

## Keyboard shortcuts

? opens a list of the keys and mouse moves that work in the view that is open, and so does the keyboard button at the end of the toolbar, or your page's own (`shortcutsButton`). caca's own site has it in the bar at the top. ? again, Esc or a click beside it closes it, and what is selected stays so. Like the other keys it works while the pointer is over the viewer, and not while someone types in a field. It is on whichever key the keyboard has it, with Shift or AltGr. On a Mac the list has Cmd and Option for Ctrl and Alt.

Where files are listed with a search box (`keyFiles`), / goes to it from anywhere in the list or the file, and is in the list of shortcuts too.

The list is made from the keys themselves (`viewer/src/keys.js` says how they are kept), so a new key is given its words where it is given what it does. Text, pictures, sound and video have no keys of the viewer's. Beside a list with a search box theirs has that one alone, and by themselves they have none.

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
