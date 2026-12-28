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
| `--cad-3d-cut`, `--cad-3d-support`, `--cad-3d-contact` | the outline of a section's cut, overhangs, what rests on the plate |
| `--cad-3d-x`, `--cad-3d-y`, `--cad-3d-z`, `--cad-3d-origin`, `--cad-3d-origin-plane` | the axes and the origin |
| `--cad-3d-grid`, `--cad-3d-grid-major` | the ground grid |
| `--cad-3d-cube`, `--cad-3d-cube-rim`, `--cad-3d-cube-edge`, `--cad-3d-cube-text`, `--cad-3d-hover` | the view cube, and the part of it under the pointer |

Circuit boards and schematics take any CSS colour:

| Variable | Colours |
| --- | --- |
| `--cad-board-backdrop` | behind a board, and its holes |
| `--cad-board-top`, `--cad-board-bottom`, `--cad-board-inner-1` to `-8` | copper |
| `--cad-board-top-silk`, `-mask`, `-paste`, and the same with `bottom` | silkscreen, solder mask, paste |
| `--cad-board-outline`, `--cad-board-drawing` | the board's edge, every other layer |
| `--cad-board-picked`, `--cad-board-measured` | what is selected, the measuring line |
| `--cad-sheet-paper`, `--cad-sheet-desk` | a schematic's paper, and what is around it |
| `--cad-sheet-wire`, `-bus`, `-label`, `-symbol`, `-symbol-fill`, `-name`, `-field`, `-number`, `-sheet`, `-note`, `-frame` | what KiCad gives a colour each |
| `--cad-sheet-picked` | the selected net or symbol, and the measuring line |

The board in 3D sits on `--cad-backdrop`.

The font is the page's.

### Icons

```js
mount(element, { icons: { steps: { extrude: '<svg …>' }, tree: { folder: '<svg …>' } }, … });
```

`icons.js` has the names, in six groups: `steps`, `tree`, `tools`, `play`, `files` and `exports` (by the kind of file: `step`, `x_b`, `3mf`). What you leave out keeps the viewer's own. They go in the page as markup, so never build one from a file.

## The site

A theme is one block in `site/src/themes.css`. To add one:

1. Copy the `:root[data-theme="dark"]` block, give it a new name and change the values.
2. Add an `<option>` with that name to the list in `site/index.html`.

The page and the viewer both take their colours from it.
