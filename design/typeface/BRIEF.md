# Vaultite type: design brief

> Historical Stage 1 document. The current direction and corrected assessment are in [ASTRA.md](ASTRA.md).

**Purpose.** A type family that is Vaultite's own, drawn from scratch: no outlines copied from any font, references
used only for proportions and metrics. It replaces PT Serif, Inter and SF Pro across vaultite.com and the app.

**Roles.** The Serif is for what is written: headlines, notes, AI replies. The Sans is for the interface: menus, tabs,
labels, buttons. The Mono is for code and the CLI. All three share one skeleton, so they set together on a line.

**Sizes.** Serif Regular for text at 14 to 21 px (notes, replies, the site's body copy). Serif Light for display at
32 px and up (the hero, note titles). Sans Regular at 12 to 15 px. Mono at 12 to 14 px.

**Voice.** Calm, sturdy, warm, exact. Light and quiet at display sizes, solid and even in text. Cut, not carved:
the details are flat facets, not flourishes.

**Not this.** Not the high-contrast condensed display serif (Instrument Serif and its many copies), not the generic
geometric grotesk (Geist, Inter). Our Light keeps low contrast and open widths; our Sans gets wide rounds, narrow
straights and the family's cut.

## The skeleton (units per em: 1000)

| | |
| --- | --- |
| x-height | 540 (big, for reading at small sizes) |
| caps | 720 |
| ascenders | 770 |
| descenders | -230 |
| figures | 700 |
| line | 960 / -290 (1.25) |
| overshoot | 10 to 13 |

Text cut: stems 90, hairlines 40 (contrast about 2.2:1, sturdier than Tiempos, close to PT Serif's colour).
Display cut: stems 52, hairlines 22, wider counters and tighter spacing than the text cut.

## What makes it Vaultite's

1. **The facet.** Nothing is bracketed with a curve. A serif is a wedge leaving the stem by two straight facets,
   a steep one then a long flat slope to a sharp tip, like a cut stone's edge. Terminals (a, c, e, r, s, y, j, f)
   are sliced at one shared angle, never balled.
2. **The gem dot.** The dots of i and j, the period, colon and comma are tiny cut stones: a flat table, a short crown,
   a pointed pavilion. At 16 px they read as dots; at display size they are Vaulty's gem.
3. **The g's ear.** The two-storey g carries a small faceted stone on its bowl's shoulder, flat on the x-height and
   pointed at its end: the letter where the family's idea is plainest.

## Family plan

1. **Serif** first (stage 1: the control characters in Regular and Light, then a first full lowercase).
2. **Sans** on the same skeleton: near-monolinear, wide round o/d/g beside narrow n/r/t/f, terminals on the
   Vaultite cut (stage 1 proves the skeleton with n o H O a g).
3. **Mono** last, on the same skeleton, from the Sans's shapes with serifs borrowed from the Serif's wedge where
   a narrow letter needs width (i, l, r).

Then: italics for the Serif, a Medium and a Semibold, a variable font from the masters, and hinting for Windows.
