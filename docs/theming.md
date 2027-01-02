# Theming

Every colour is a CSS variable, in the 3D view too. When they change, an open viewer changes with them: it follows the system's light or dark setting, and `class`, `style` and `data-theme` on anything around it.

## The viewer

Set these on `.cad-root`, in a stylesheet that comes after `viewer.css`.

```css
.cad-root { --cad-panel: white; --cad-ink: black; --cad-3d-grid: #ccc; }
```

| Variable | Colours |
| --- | --- |
| `--cad-backdrop` | behind the model. Any `background`, gradients too |
| `--cad-panel`, `--cad-panel-solid`, `--cad-head`, `--cad-bar` | floating panels, solid ones, their headings, the timeline bar |
| `--cad-line`, `--cad-line-soft` | borders. The first is also the empty part of the loading bar, and the browser's scrollbar |
| `--cad-ink`, `--cad-ink-2`, `--cad-ink-3` | text, from strongest to faintest. The faintest is also the browser's scrollbar with the pointer over the list |
| `--cad-hover` | a row or button under the pointer |
| `--cad-field` | the search box and tabs over a list of files. They have no colour of their own without it |
| `--cad-pick`, `--cad-pick-line` | what is selected: its background, and its outline, the marker on the timeline and the loading bar |
| `--cad-warn` | "no timeline" and the like |
| `--cad-shadow` | under floating panels. A `box-shadow` |
| `--cad-icon-part`, `--cad-icon-hot` | the icons: the part, and what a step did to it |

`--cad-scale` is how big the text, buttons, icons and view cube are: `1.25` makes them a quarter bigger. Set it before the viewer is mounted.

The 3D view takes hex or `rgb()`:

| Variable | Colours |
| --- | --- |
| `--cad-3d-body`, `--cad-3d-edge`, `--cad-3d-wire` | bodies with no colour of their own, edges, edges in wireframe |
| `--cad-3d-sketch`, `--cad-3d-plane` | sketches and construction planes |
| `--cad-3d-picked`, `--cad-3d-measured`, `--cad-3d-between` | the picked step's sketch, what is measured, the gap between two picks |
| `--cad-3d-lit`, `--cad-3d-lit-rim` | what a click would select, and the line around that. White and black, so that they pass for none of the other colours |
| `--cad-3d-cut`, `--cad-3d-support`, `--cad-3d-contact` | the outline of a section's cut, overhangs, what rests on the plate |
| `--cad-3d-overlap`, `--cad-3d-touching`, `--cad-3d-tight`, `--cad-3d-close`, `--cad-3d-loose` | the gap check: parts that overlap, that touch, that are under 0.1 mm apart, under 0.3 mm, and under 0.5 mm |
| `--cad-3d-x`, `--cad-3d-y`, `--cad-3d-z`, `--cad-3d-origin`, `--cad-3d-origin-plane` | the axes and the origin |
| `--cad-3d-grid`, `--cad-3d-grid-major` | the ground grid |
| `--cad-3d-cube`, `--cad-3d-cube-rim`, `--cad-3d-cube-edge`, `--cad-3d-cube-text`, `--cad-3d-hover` | the view cube, which has the panels' colours unless you set these, and the part of it under the pointer |

Circuit boards and schematics take any CSS colour:

| Variable | Colours |
| --- | --- |
| `--cad-board-backdrop` | behind a board, and its holes |
| `--cad-board-top`, `--cad-board-bottom`, `--cad-board-inner-1` to `-8` | copper |
| `--cad-board-top-silk`, `-mask`, `-paste`, and the same with `bottom` | silkscreen, solder mask, paste |
| `--cad-board-top-fab`, `-courtyard`, `-adhesive`, and the same with `bottom` | fabrication, courtyards, adhesive |
| `--cad-board-comments`, `-eco-1`, `-eco-2`, `-margin` | KiCad's layers of those names |
| `--cad-board-outline`, `--cad-board-drawing` | the board's edge, every other layer. The two rows above take the second when it is set and they aren't |
| `--cad-board-grid`, `--cad-board-page` | the grid's dots and the page's edge, the page's frame and title block |
| `--cad-board-picked`, `--cad-board-measured` | what is selected, the measuring line |
| `--cad-sheet-paper`, `--cad-sheet-desk` | a schematic's paper, and what is around it |
| `--cad-sheet-wire`, `-bus`, `-label`, `-symbol`, `-symbol-fill`, `-name`, `-field`, `-number`, `-sheet`, `-note`, `-frame` | what KiCad gives a colour each |
| `--cad-sheet-grid` | the grid's dots on a schematic |
| `--cad-sheet-picked` | the selected net or symbol, and the measuring line |

The board in 3D sits on `--cad-backdrop`.

The font is the page's.

### Icons

```js
mount(element, { icons: { steps: { extrude: '<svg …>' }, tree: { folder: '<svg …>' } }, … });
```

`icons.js` has the names, in six groups: `steps`, `tree`, `tools`, `play`, `files` and `exports` (by the kind of file: `step`, `x_b`, `3mf`). What you leave out keeps the viewer's own. They go in the page as markup, so never build one from a file.

In the Export menu, five formats have their program's own logo and the rest have drawings of ours..

| Format | Why it has the icon it has |
| --- | --- |
| Rhino | McNeel's logo. The shape is [Simple Icons](https://simpleicons.org)' `rhinoceros` 16.42.0 (a CC0 set; the logo is still McNeel's trademark), in the text's colour and with nothing else changed. McNeel's staff say on its forum that others may use the logo [for plug-ins](https://discourse.mcneel.com/t/can-we-use-the-rhino-icon-in-tekla-rhino-and-revit-plug-ins/223359) and [more widely](https://discourse.mcneel.com/t/use-of-rhino-and-grasshopper-logo/202468), and its [trademark page](https://www.rhino3d.com/mcneel/trademarks/) has one-colour versions. |
| Fusion | Autodesk's icon for it. From [Rune Icons](https://github.com/Runeicons/runeicons/blob/0fcde534207fe20acbd8e3e5b1bce8f4b627fff3/public/brand-logos/fusion-360.svg) `fusion-360`; its oranges are three shades of the text's colour, its numbers are rounded, and the small letters under the F are left out. |
| SolidWorks | The Dassault Systèmes mark that starts the SOLIDWORKS logo. From Simple Icons 16.42.0, `dassaultsystemes`, which has it for SolidWorks too; only the colour is changed. |
| Parasolid | Generic cube |
| FreeCAD | FreeCAD's one-colour logo, from Simple Icons 16.42.0, `freecad`; only the colour is changed. |
| SolidCraft | SolidCraft's one-colour logo, from [its repository](https://github.com/bherbruck/solidcraft/blob/29b585354926a202ecf4bf1c5d0054fdb0cfdfdb/assets/branding/logo/solidcraft-mark-mono-black.svg); only the colour is changed. |
| OpenUSD, 3MF | Ours: OpenUSD's licence leaves out its marks, and 3MF's logo has no published SVG or terms. |
| STEP, IGES, STL | Ours: they are standards, not programs. |

To show another logo, pass it in `icons.exports`.

## The site

A theme is one block in `site/src/themes.css`. To add one:

1. Copy the `:root[data-theme="dark"]` block, give it a new name and change the values.
2. Add that name, and the word for its tooltip, to `THEMES` in `site/src/theme-choice.js`. The button in the bar goes through that list.
3. Draw its icon in `site/src/style.css`, with rules for `[data-picked="<name>"]` beside those for day and night. Without them the button shows auto's icon.

The page and the viewer both take their colours from it.
