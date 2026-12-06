# Proof critiques, stage 1

> Historical Stage 1 document. The current direction and corrected assessment are in [ASTRA.md](ASTRA.md).

What a type director would say at each review, and what changed. Before and after proofs: `specimens/proofs/`
(round 0 glyph proofs and zooms), `specimens/round1/`, `specimens/round2/`, and the final set in `specimens/`.

## Round 0: the control characters (`proofs/r0-glyphs.png`, `proofs/r0-strings.png`, `proofs/z1-zoom.png`)

- **e** lost its lower stroke (a cut meant for the eye took it too), and its bar looked like a ledge sticking out
  of the eye. Fixed: cuts now apply only to what came before them; the eye's widest point sits above the bar.
- **a** ended in a flat flag, and its stem had a notch where the hook met it. Fixed: the terminal is now a sharp wedge
  sliced at 35 degrees, the stem runs into the hook.
- **g**'s lower loop was boxy, two strokes overlapping into a tube; the ear was a big blade. Fixed: one wide ring under
  the baseline, flat on top where the link runs in; the ear became a small cut stone.
- **v** lost its left serif to a cut. Fixed, and diagonals got their own serif that sits on a slanted stroke.
- **Spacing**: H's serifs touched in HH, n's nearly did. Caps side bearings up 10 units, lowercase up 6.
- **Sans a** was broken (its bowl's top stroke ran away to the left). Rebuilt on the Serif a's bowl construction.

## Round 1: the first full alphabet and the specimens (`round1/`)

- The face reads as its own: warm, sturdy, low contrast, with facets that show at display size and disappear into
  even texture at 16 px. Clearly away from Instrument Serif (`round1/compare-light.png`).
- **y** had a straight slab foot that spoiled the hero headline. Redrawn as a curved tail ending on a sliced terminal.
- **k** was the darkest letter at 16 px (`round1/note-dark.png`: "keeping", "weekly"): its leg met the arm in a blob.
  Rebuilt so the leg starts inside the arm, then thinned twice.
- **Regular** a touch light beside PT Serif in text: stems 86 to 90, hairlines 38 to 40.
- **Light** read slightly condensed (tall rhythm with thin stems): counters and rounds widened about 5%, so the
  display cut stays open and calm, never the condensed display look.
- **a** sat small in text: widened 3% and its bowl raised.
- **j** opened a gap in "projects", **ft** in "drafts": j's hook now tucks under the letter before it, f and t
  sit closer.
- **g**'s ear stopped in a vertical cut: now pointed, like a stone's girdle.

## Round 2 (`round2/`)

- Hero and note page hold together; the y no longer jumps out. Tail rebuilt once more as one stroke, so the arm
  runs into it without a kink.
- **k** still a little dark: arm and leg thinner, the joint shorter.
- **g**: the ear's underside met the bowl with a notch; moved inside the bowl's stroke.

## Left for stage 2

- Kerning (To, Tw, Av, Va) and a spacing pass with full control strings for every letter.
- Caps: the rest of the alphabet; I and L sit tight in the Light (HIL).
- The Sans beyond n o H O a g, then the Mono.
- Interpolation-compatible outlines (one point structure across masters) for a variable font.
- Optical checks at 13 px and on low-resolution screens, then hinting.
