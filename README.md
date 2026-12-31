# taalaikabylov.xyz

A workshop without walls. Plain files, no framework and no build step on the server.

- `index.html`: the entry screen, the card, the list of stories, all styles
- `text.html`: the same stories as a finished page without scripts
- `data.js`: texts, photos, order of the stories
- `js/ui.js`: stories, addresses (`/#yurt`), dialogs. Works without 3D
- `js/world.js`: the workshop, the things in it, the camera and the quality levels (three.js, bundled in `vendor/`)
- `js/render.js`: light, air, shadows and the way a frame gets to the screen
- `js/nature.js`: land, ridges, trees, grass, flowers and stones
- `tex/`: textures, all made by the programs in `tools/bake/`, no borrowed models or pictures
- `js/marks.js`: where the markers stand on the screen
- `js/terrain.js`, `js/terrain-worker.js`: the land
- `poster.webp`, `poster-tall.webp`, `og.jpg`: stills of the first view

After editing `data.js` or anything in `js/`:

    node tools/build-text.mjs

After changing how the workshop looks (needs Chrome):

    node tools/test/poster.mjs

Checks in the installed Chrome (about two minutes; `T02` alone runs one):

    node tools/test/run.mjs
    node tools/test/run.mjs T02

To look at it locally:

    python3 -m http.server 8000
