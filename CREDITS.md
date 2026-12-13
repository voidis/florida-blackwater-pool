# Credits

All fish models and their textures are built for this project. They are not
stock or downloaded assets.

- Florida gar (*Lepisosteus platyrhincus*): `scripts/make-gar.py`
- Largemouth bass (*Micropterus salmoides*): `scripts/make-bass.py`
- Bluegill (*Lepomis macrochirus*): `scripts/make-bluegill.py`
- Sailfin molly (*Poecilia latipinna*): `scripts/make-molly.py`
- Shared mesh, fin, eye and rig helpers: `scripts/fishlib.py`

Body shape, fin layout, colour and scale patterns were modelled from
reference photographs and species descriptions of live fish, including
Florida Museum and FWC species pages, USGS species records and Fishes of
Texas. The largemouth bass is the largemouth (*Micropterus salmoides*), not
a smallmouth: its lateral band starts high behind the eye, breaks into oval
blotches at mid body and closes into a solid stripe at the caudal peduncle.
The bluegill bars stop above the belly and the soft dorsal keeps its black
blotch at the rear base. The gar carries round spots on the head, body and
fins plus a pale yellow iris. The molly has horizontal rows of dark spots
with blue-green glints between them, an orange-marked sail and an orange
centre and black rim on the tail. The textures are generated procedurally
in the build scripts, not copied from those photographs.

The fish are animated by the project's own Swim clips, built with the models
in Blender, plus species-specific path motion in `src/fish.js`. The gar glides
on long shallow arcs, the bass patrols and surges, and the bluegill hovers
with short flicks. Swimming speed drives the tail-beat rate. The bluegill and
bass Swim clips also carry a slow, mirrored pectoral-fin fan.

The scene is a tiled pool behind a gallery window, not a glass tank. The pool
is 4.2 m by 2.8 m by 1.3 m; the fish paths were stretched to use it, and the
hold, surge, hover and flick behaviour is unchanged. It holds two Florida
gars, three largemouth bass, eight bluegill and a school of twelve sailfin
mollies. Alligator gar do not occur in the Everglades, so the second gar is
the local Florida gar.

## View controls

- Hold the left mouse button (or a touchpad click-drag) and move sideways to
  pan the view left and right. The aim slides with the camera, so the window
  does not tilt. Arrow keys pan too.
- Scroll, or use + and -, to zoom. Zoom and pan both hold the bokeh focus on
  the fish plane.

## Rendering and physics

- 4K stills (3840 x 2160) by default in `scripts/shot.mjs`. `bun scripts/fps.mjs`
  reports the live frame rate and the quality tier it settled on.
- Ground-truth ambient occlusion (GTAO), SMAA, a 4096 shadow map, 1024 cube
  reflections, 2K sand textures, and denser water and substrate meshes. The
  still looks through a 90% transmission buffer for the gallery glass. The
  live view cannot afford a second render of the whole pool behind that pane,
  so it uses a thin additive reflection layer instead: the refraction through
  22 mm of glass is about a centimetre, while the pool itself is then drawn
  once, at full resolution. Live AO runs at half resolution; it is soft and
  denoised, so the picture does not lose anything visible.
- Each fish is a skinned mesh with clearcoat skin, iridescent silver on the
  molly and bluegill, caustic dapples from the surface, wet eyes and sheened
  fins. Skin maps are baked at 3072 x 2048 for the bass and bluegill,
  4096 x 2048 for the gar and 2048 x 1024 for the molly, with normal maps at
  2048 x 1366 for the bass and bluegill, 2048 x 2048 for the gar and
  2048 x 1024 for the molly, and 8x anisotropy so the scales stay sharp at an
  angle.
- Each scale has a baked dark free edge and a bright lip just inside it, so
  the flank reads as scales at close range instead of soft paint. The molly
  sail, the molly tail and the bluegill soft dorsal carry their own fin maps,
  because their real markings differ from the other fins.
- The bass and bluegill iris is a baked texture with a corneal catchlight.
  The bass eye sits behind the jaw hinge, not on the snout tip.
- Ambient occlusion and anti-aliasing stay on at every live quality tier.
  Bloom steps down first, and the resolution floor is 0.84 rather than 0.72,
  so the pool keeps its detail on a slower GPU. The glass pane is never drawn
  opaque: that was the milky white pool.
- Fish do not pass through each other: each body is an oriented capsule and
  a three-iteration separation solver keeps the capsules apart, with a
  decaying offset so a fish eases back onto its path. The same pass keeps
  fish off the walls, sand, waterline and glass.

