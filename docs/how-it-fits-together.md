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
- `early.js`: the parts of a big STEP file that are ready, drawn while the rest is read
- `boards/`: circuit boards, see below. Loaded when one is opened
- `up.js`: the turn that stands a design up, whichever axis is up in it, and what the up button goes through
- `picking.js`: what is under the pointer. It goes by boxes around every 64 triangles and pieces of edge, since a click that looked at each of the millions in a big design held the page up
- `turn.js`: how the mouse, a finger and the view cube turn the 3D view, and the turn to a side of it. three.js's OrbitControls only pans and zooms, as it stops at the top and the bottom
- `spacemouse/`: a 3Dconnexion SpaceMouse. `index.js` finds one and shares it between viewers, `gamepad.js` picks it out of the browser's gamepads, `feel.js` has how fast and smooth it is, `driver.js` talks to 3Dconnexion's driver on the same computer, and `view.js` moves the camera for both. Only the driver may make a browser ask for permission, and only Chromium on a Mac, where there is no other way. WebHID always asks, so it isn't used. 3Dconnexion's own script isn't either, as its licence doesn't go with the GPL. The tests only have stand-ins for the device and the driver, so try a change with a real one too
- `objects.js`, `tree.js`, `text.js`, `dom.js`: what those are built with
- `progress.js`, `progress-line.js`: how far an opening is, in words and as a number, and the line and bar that show it

A page can serve `viewer/src` as it is with an import map, which is what atlantis does.

## Circuit boards

unc doesn't read these. The top-level `boards/` does, with code from Hack Club's [fart](https://github.com/hackclub/fart) and what that borrowed: KiCanvas for KiCad's files and tracespace for Gerber's. Vite builds it into one file, `viewer/src/boards/reader.js`. That file is not committed: `npm run boards` makes it, and `dev`, `build`, `test` and `npm pack` do so first. `boards/NOTICES.md` says what is whose, and the licences travel beside the built file.

Every kind of file becomes the shapes that `boards/model.ts` describes, in millimetres with y down. In `viewer/src/boards/`:

- `files.js`: which files are boards, and which go together: a KiCad project's sheets, or one board's Gerbers out of several
- `worker.js`: reads them off the page, and works out what copper joins what
- `index.js`: the viewer, with `board.js` (the layers), `solid.js` (3D), `sheet.js` (the schematic) and `bom.js` (an interactive BOM's table, with `edge.js` for the edge that resizes it)
- `models.js`: the parts' 3D models, as `solid.js` puts them on the board. The board shows first, with a box for each part, and each model takes its boxes' place when unc has read it, once for all its copies. `files.js` finds them among the files the board came with
- `render.js`, `compile.js`, `space.js`, `pick.js`: drawing on a canvas, panning, and what is under the pointer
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

OpenCascade (7.6 MB, for FreeCAD, STEP, IGES and BREP) is copied into the built site, and is only downloaded when a file needs it.

## The server

`static.js` reads the built site once and serves it. `proxy.js` is described in [proxy.md](proxy.md) and `lcsc.js` in [prices.md](prices.md). None uses anything but Node.
