# Florida Blackwater Pool

A real-time WebGL pool scene: a tiled Florida blackwater pool behind a gallery
window, with largemouth bass, bluegill, Florida gar and sailfin mollies.

**Live scene:** https://voidis.github.io/florida-blackwater-pool/

![The pool](docs/preview.jpg)

[Full 4K still (3840 x 2160)](docs/pool-4k.jpg)

## Controls

- Hold the left mouse button (or a trackpad click-drag) and move sideways to
  look left and right. The arrow keys pan too.
- Scroll, or press `+` and `-`, to zoom.

## Run it

Needs [Bun](https://bun.sh) (or Node 20 and npm).

```sh
bun install
bun run dev
```

Open http://127.0.0.1:5173/.

```sh
bun run build               # production build in dist/
bun scripts/fps.mjs         # live frame rate and quality tier
bun scripts/check-live.mjs  # pan and fish collision check
```

Start `bun run dev` before the last two: they open a local Chrome and load
http://127.0.0.1:5173/.

## What is here

- `src/` — scene, water, caustics, fish motion and collisions, post-processing.
- `public/models/` — the four fish GLBs with their baked colour, normal and eye
  maps embedded.
- `scripts/make-*.py` — Blender builds for the fish and their textures.
- `CREDITS.md` — sources, reference species and rendering notes.
- `.github/workflows/pages.yml` — builds the site and publishes it to GitHub
  Pages on every push to `main`.

The 4K stills and the loose texture PNGs are not in the repo: the stills are
large, and the PNGs repeat what is already inside the GLBs.
