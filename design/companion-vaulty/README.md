# Companion: Vaulty in the cursor (design reference)

Lucas's decisions (2026-12-03, from mockups in `mocks/`):

- **Default cursor: arrow + face.** The arrow keeps doing the precise pointing (today's `Cursor.tsx` arrow). A tiny face of the chosen character (~16 px) sits at the left of the name tag and shows its mood while it works: idle blink, thinking (eyes look up toward the action word, the tag's ••• dots keep pulsing), oops on an error (wide eyes, small "o"), done.
- **Task done moment:** the tag's face grows into the full character below the cursor, hops with squash/stretch and two sparkles for about 1.5 s, then shrinks back into the tag. See `mocks/vaulty-r3-3-hybrid.mp4`.
- **"Character" as the pointer is dropped** (the sprite alone covers text and its click point is unclear). Options: Arrow (today, no face) and Arrow + face (default).
- **Companion settings page** (`mocks/vaulty-r3-companion-settings-mock.jpg`, markup in `reference/settings.html`): pick a character, the cursor style, and "Moments" switches (celebrate when a task is done: on; show its mood in the name tag: on; turn in 3D when it moves far: off).
- **Characters:** Vaulty (smooth faceted gem, the default), Vaulty Layered (chunky eye-level), Terminal (graphite gem, phosphor-green eyes, scanlines), Holo (iridescent facets), and "Your own" (a sprite sheet PNG: 4 rows idle / thinking / happy / oops). **No Boo** (the ghost in the mock is out).

## The character

- Shape: the Vaultite gem (`vaulty-gem.png`) as pixel art: 8 facet polygons in a 512 space (see `F` and `OUT` in `reference/pixel-gem-2d.html`), facet shades `#b5f2e8 #7fe7d8 #3fcfbc #2fb8a6 #23998b #1a7d71`, outline `#061014`.
- Eyes: two 2×3 dark blocks (`#0b1a1f`) with one white shine pixel; happy = ^ ^ chevrons; oops = wider eyes + small "o". Lucas liked these eyes a lot; keep them simple (detailed Pokémon-style eyes read as creepy).
- "Vaulty" (smooth): a low-poly cut gem built from those facets, flat toon shading per facet, light from top-left, crisp 1 px outline, rendered at ~180 px and scaled nearest-neighbour so only the edges read as pixels (`reference/gem3d.js`, mode A). "Vaulty Layered": the chunky 28-px art seen from ~12° down (mode C).
- Animation timings used in the mocks: `reference/stage.js` (cursor spring stiffness 380 as in the app, tag offsets 13/18 px, dots 1 s pulse) and `render.js` (`ANIMS`).

These files are references for look and timing, not production code: build it properly inside `plugins/core/companion` (Cursor.tsx, Overlay.tsx) and the settings UI, crisp at any DPI (pixel art scaled with nearest-neighbour / image-rendering: pixelated), light on CPU.
