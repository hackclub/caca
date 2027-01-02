# How it fits together

```
unc (npm)      reads a file: meshes, parts, joints, timeline, measurements
  ↑
viewer/        draws what unc gives, inside any element
  ↑
site/          ways to open a file, and the page around the viewer
  ↑
server/        serves the built site, and fetches links and prices browsers can't
```

Each part knows only the one above it. atlantis uses `viewer/` with its own page and its own server.

## The viewer

- `viewer.js`: one design in the canvas, from its opening to `destroy()`
- `files.js`: a list of files with a preview of the picked one, for zips and folders, and previews of text, pictures, sound and video
- `files-sidebar.js`: the search box and tabs over that list, when a page asks for them. `key-files.js` picks the key files by name, folder and size, after Hack Club's [fart](https://github.com/hackclub/fart), and `onshape.js` finds links to Onshape in Markdown
- `media.js`: the browser's own player for sound and video. What plays is up to the browser, so when one refuses a file this says what kind it holds
- `krita.js`: the picture Krita saves inside a `.kra`. Its layers aren't read
- `programs.js`: what the viewer says about each kind of file, and which kinds there are
- `markup.js`, `icons.js`, `theme.js`, `light.js`, `shade.js`, `section.js`: its parts, icons, 3D colours, lighting, the darkening of corners and the face a section leaves
- `early.js`: the parts of a big STEP file that are ready, or a big CATIA part's own rough mesh, drawn while the rest is read
- `boards/`: circuit boards, see below. Loaded when one is opened
- `surfaces.js`: which of a body's faces are one surface, and which curves one edge, so that a cylinder and its rim are picked whole
- `pointing.js`, `lit.js`: the pointer in the 3D view, and what lights up under it. What is measured is drawn by `lit.js` too, so that both look alike. A click and the light ask the same `aim()` in `viewer.js`, so a new thing to click lights up once `aim()` gives it. It looks once a frame at most, less often where looking takes long, and draws only when something else is under the pointer
- `up.js`: the turn that stands a design up, whichever axis is up in it, and what the up button goes through
- `gaps.js`: the gaps between parts, in colour and as labels. unc's `measure.clearances` gives them as it finds them, and what came since the last quarter of a second becomes one mesh. Two parts by themselves are measured twice: their sides first, and then their colours, which take longer
- `picking.js`: what is under the pointer. It goes by boxes around every 64 triangles and pieces of edge, since a click that looked at each of the millions in a big design held the page up
- `round.js`: round faces with more sides than the file gives them, which unc's `rounded` works out. Files stop at about 24 sides a turn, where a shaft can seem to touch a hole that it has room in. A tenth of a second of it is done before the design is first drawn, and the rest in short turns after, what is seen first. A design gets 1.5 million triangles more at most, a phone 300,000. The design that unc gave isn't changed, so exports are the same
- `cube.js`: the shape of the view cube, with the part of it that each face, edge and corner is, and what is drawn on its sides
- `fold.js`: how the browser, folders and the rows under an arrow slide open and shut. `foldable(details)` does it for a `<details>` of a page's own too
- `grow.js`: how a dialog's height follows what is in it. It also keeps one that is filled again scrolled as it was
- `icon-motion.js`: how a button's icon turns into another, or jumps when its button is used
- `sweep.js`: the box that selects bodies, and which of them it takes. It goes by their triangles on screen, which it works out once for a drag, and only where the box round a body doesn't settle it
- `framing.js`: where the camera goes to have something fill the view
- `turn.js`: how the mouse, a finger, the arrow keys and the view cube turn the 3D view, and the turn to a side of it. three.js's OrbitControls only pans and zooms, as it stops at the top and the bottom
- `browser-edge.js`: the right edge of the browser and of a board's lists, which drags
- `outlines.js`: the lines down the sides of round faces, in wireframe
- `ease.js`: a view that zooms by itself, smoothly
- `centre.js`: the point a drag turns the view around, chosen as it starts
- `fade.js`: the faded edges of the timeline where there is more of it
- `moves.js`: where the parts that were moved are and were, for Reset and Ctrl+Z
- `steps.js`: what Ctrl+Z takes back, moves and things hidden or shown in one list. Something new that can be undone adds a step with `undo` and `redo` to it
- `spacemouse/`: a 3Dconnexion SpaceMouse. `index.js` finds one and shares it between viewers, `gamepad.js` picks it out of the browser's gamepads, `feel.js` has how fast and smooth it is, `driver.js` talks to 3Dconnexion's driver on the same computer, and `view.js` moves the camera for both. Only the driver may make a browser ask for permission, and only Chromium on a Mac, where there is no other way. WebHID always asks, so it isn't used. 3Dconnexion's own script isn't either, as its licence doesn't go with the GPL. The tests only have stand-ins for the device and the driver, so try a change with a real one too
- `objects.js`, `tree.js`, `text.js`, `dom.js`: what those are built with
- `progress.js`, `progress-line.js`: how far an opening is, in words and as a number, and the line and bar that show it

A page can serve `viewer/src` as it is with an import map, which is what atlantis does.

## Circuit boards

unc doesn't read these. The top-level `boards/` does, with code from Hack Club's [fart](https://github.com/hackclub/fart) and what that borrowed: KiCanvas for KiCad's files and tracespace for Gerber's. Vite builds it into one file, `viewer/src/boards/reader.js`. That file is not committed: `npm run boards` makes it, and `dev`, `build`, `test` and `npm pack` do so first. `boards/NOTICES.md` says what is whose, and the licences travel beside the built file.

[board-formats.md](board-formats.md) says how the files are laid out, and what isn't read of them.

Every kind of file becomes the shapes that `boards/model.ts` describes, in millimetres with y down. In `viewer/src/boards/`:

- `files.js`: which files are boards, and which go together: a KiCad project's sheets, or one board's Gerbers out of several
- `worker.js`: reads them off the page, and works out what copper joins what
- `index.js`: the viewer, with `board.js` (the layers), `solid.js` (3D), `sheet.js` (the schematic) and `bom.js` (an interactive BOM's table, with `edge.js` for the edge that resizes it)
- `models.js`: the parts' 3D models, as `solid.js` puts them on the board. The board shows first, with a box for each part, and each model takes its boxes' place when unc has read it, once for all its copies. `files.js` finds them among the files the board came with
- `render.js`, `compile.js`, `space.js`, `pick.js`: drawing on a canvas, panning, and what is under the pointer
- `layers.js`, `filter.js`: the order layers are drawn in, and the selection filter. These and `pick.js` go by what KiCad's editor does, read in its source. No code of KiCad's is in them
- `grid.js`, `keys.js`: KiCad's grid, and which key does what. Each view has its own list of keys, and these go by KiCad's source too
- `colours.js`: the colours, all CSS variables

An `ibom.html` is a page with scripts from whoever made it. It is never run: its data is read out of the text.

## The site

- `main.js`: the start page, and one opening at a time
- `icon.svg`, and `public/` beside `src/`: the icon, and the pictures for a link to caca and a phone's home screen. The link's picture has caca.arcaege.dev in its address in `index.html`, so change that if you host your own
- `text.js`, `markdown.js`, `callouts.js`, `highlight.js`: Markdown laid out, and code in colours with its lines numbered. Loaded when such a file is opened. Markdown is sanitised, as it can hold any HTML
- `cost.js`: what a parts list adds up to, by the names of its cost and quantity columns
- `lcsc.js`: the LCSC parts in it, and what those with no cost come to at LCSC's prices ([prices.md](prices.md))
- `table.js`, `csv.js`: a CSV or TSV as a table, loaded when one is opened. `csv.js` finds the rows, what separates the cells, how wide the columns are and the web addresses, and doesn't touch the page. `table.js` draws only the rows near the view, so a long file opens as fast as a short one. A row is read from the text when it is drawn. Only `http` and `https` addresses are links
- `file-list.js`: the draggable edge of the list of files
- `files-plugin.js`: files from a picker or a drop as a unc plugin, so that together they behave like a zip's. A zip among them opens like a folder, and so does one in that. The small ones, 256 MB together and four deep, open with the rest. Any other is a closed folder until someone clicks it, when the viewer calls its `open()` and this lists what is in it. Only a zip's list is read then, and each file is unpacked when it is opened. A zip over 2 GB, or one within a zip that unpacks to far more than its size, is refused
- `kicad-library.js`: gets the 3D models that come with KiCad from its library on gitlab.com, when a board that names them is shown in 3D. Only their names are sent. They aren't kept in this repo or on the server
- `links.js`: a share link as the address its file downloads from
- `fetch-link.js`: downloads it
- `repos.js`, `fetch-repo.js`: a git repo's address, however it is written, and the list of its files. [git-repos.md](git-repos.md) says how
- `reach.js`: gets an address straight from its site first, and through the proxy if that fails
- `themes.css`: the themes

Whatever is opened becomes one of unc's collections, even a single file, so there is one way through.

OpenCascade (7.6 MB, for FreeCAD, STEP, IGES and BREP) is copied into the built site, and is only downloaded when a file needs it. So is cadmpeg, which comes with unc and reads other CAD programs' files and writes all exports but 3MF and STL: it is in a part for each format, of 2 to 13 MB.

## The server

`static.js` reads the built site once and serves it. `proxy.js` is described in [proxy.md](proxy.md) and `lcsc.js` in [prices.md](prices.md). None uses anything but Node.
