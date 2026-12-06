# Vaultite Display · the display cut, 6 December 2026

Lucas likes Vaultite Text, but next to Anthropic Serif (anthropic.com) and Tiempos Headline 300 (Klim, live on
appliedcompute.com) it looks lighter and airier. He asked for a cut with darker colour, tighter spacing, a bigger
x-height and sharper, shorter serifs. This is that cut: **Vaultite Display**, one Regular style.

After rounds 1 to 4 he asked for it "a bit longer, more horizontal, like Anthropic's": broader round letters and a
wider set, keeping the colour, x-height and serifs. Rounds 5 to 7 do that; round 7 is the current cut.

![Vaultite Display, Anthropic Serif and Tiempos Headline at 76, 44 and 22 px](specimens/display/round7/final.png)

## Why a separate family

I tried the other option first in my head: a heavier optical end of Vaultite Text. It would mean one family whose
spacing and serifs change with size, and Vaultite Text's 16 px texture is the thing Astra worked hardest on. The
display changes (tight spacing, short serifs, tall x-height) hurt it at 16 px. See the native proof below. So
Display is its own family, drawn from the same Source Serif 4 input with the same signature letters, and Text stays
as it is for reading. Use Display from about 20 px up, Text below.

## What it is

- **Base.** The vendored Source Serif 4 variable font, instanced at weight 465 and optical size 32. The optical size
  sits between Text's 16 and Source Serif's 60 display end: thinner hairlines and crisper serifs than Text, without
  the display end's spindly contrast. Weight 465 gives the colour of the references at the wider set.
- **Taller x-height.** Lowercase outlines are stretched only between baseline and x-height: x-height 530 against a
  cap height of 700 (Text: 500 to 516). Ascenders are compressed slightly above the x-height so they end at 790, and
  descenders at -235. Stems keep their width because the stretch is vertical.
- **Shorter, sharper serifs.** Source Serif draws each foot and head serif as its own small contour. The build finds
  them, finds the stem each one hangs from, and pulls the part past the stem in to 62% of its reach, with the tip
  thinned to 68% of its height. That makes the wedge steeper and the end crisper. Lowercase head flags are pulled in
  to 72%.
- **Anthropic-like width.** Everything is 7% wider by scale. On top of that, round letters get their counters opened:
  a piecewise horizontal map that is linear inside each counter and leaves the stems alone, so `n` gains 55 units,
  `o` 22, `H` 78, `O` 100, without heavier stems. Letters with no counter to open (`v w y x s r t z`, `A V W Y T S Z`)
  are scaled 2 to 8% instead, so they keep pace. Our `n`, `o`, `h`, `a`, `m` now come within 1 to 4% of Anthropic
  Serif's advance widths (619 against 642 for `n`, 578 against 578 for `o`).
- **Tighter spacing.** Each side loses 10 units on lowercase, 5 on capitals and diagonals, 6 on figures; the word
  space is 80% of the base. Inherited kerning keeps 40% of its original correction for the new sidebearings, so
  kerned pairs tighten too, but less.
- **Ours.** Vaultite Text's redrawn `a` (open hook, asymmetric bowl), `t` (calm crown and returning foot), the small
  curved `g` ear and the raised `e` exit are carried over, mapped to this cut's proportions and drawn at its own
  measured stem (88 units on the base instance) and hairline. No outline from Anthropic or Klim is used: those fonts were only rendered by
  their own sites and screenshotted.

131 glyphs, 119 encoded characters: the same set as Vaultite Text (a to z, A to Z, figures, ASCII and common
typographic punctuation). OFL 1.1, Source's reserved name unused, like Vaultite Text.

## How I compared

`tools/display_reference.py` opens anthropic.com and appliedcompute.com in a headless Chrome, injects the same four
rows into each live page in its own loaded font, and screenshots them. The captures are in
`specimens/display/reference/`. `tools/display_specimens.py` renders the same rows in our fonts and stacks them by
size. The rows: "Own your notes." at 76 px, "agate gathering · Rhythm & Quiet 2026" at 44 px, a two-line paragraph at
22 px and again at 16 px.

Each round also measures the rendered ink: colour is the mean darkness inside the ink's box, higher is darker. Width
is the advance of "Own your notes." in ems, x-height is a share of the em, both from the browser's canvas.

| | colour 76 px | colour 22 px | width | x-height |
| --- | --- | --- | --- | --- |
| Vaultite Text Light (before) | 0.119 | 0.090 | 7.08 | 0.500 |
| Round 1 | 0.170 | 0.126 | 6.59 | 0.525 |
| Round 2 | 0.179 | 0.133 | 7.07 | 0.530 |
| Round 3 | 0.175 | 0.129 | 6.96 | 0.530 |
| Round 4 | 0.174 | 0.129 | 6.99 | 0.531 |
| Round 5 | 0.171 | 0.127 | 7.49 | 0.531 |
| Round 6 | 0.173 | 0.130 | 7.64 | 0.531 |
| Round 7 (current) | 0.173 | 0.130 | 7.66 | 0.531 |
| Anthropic Serif | 0.168 | 0.137 | 7.51 | 0.516 |
| Tiempos Headline 300 | 0.166 | 0.125 | 6.92 | 0.531 |

The numbers kept me honest, but every decision came from looking at the PNGs.

## Rounds

### Round 1: weight 460, optical size 36

`specimens/display/round1/`. The colour jumped to the references' level at once, and the short serifs read as
sharper. But it was too narrow: optical size 36 condenses the lowercase, and with tightened spacing the 44 px line
looked tall and pinched, a bit like a newspaper face. At 16 px it read condensed. The middle dot kept its wide text
spacing and left holes either side.

### Round 2: weight 470, optical size 28, 2% wider

`specimens/display/round2/`. Widening fixed the proportions: the width of "Own your notes." went from 6.59 to 7.07
ems, beside Tiempos's 6.92. The middle dot's sidebearings were cut to 60%. Looking closely at "notes." beside both
references, ours was now a little darker than both, the letters still sat further apart than Tiempos's, the serif
tips were blunt vertical ends, and the joins were heavier than Tiempos's thin hairlines.

### Round 3: weight 455, optical size 32, 4% wider

`specimens/display/round3/`. Slightly lighter and a little more contrast; serifs down to 62% of their reach with
thinner tips; 10 units off each side; word space 88%; middle dot 40%. At 76 and 44 px the rhythm now matches Tiempos
closely, with our own `a`, `g` and `t` still clearly ours. But an alphabet proof at 72 px showed capitals and
diagonals crowding: `ABCDEF` was tight and `VW`, `WX` serifs touched, because the same 10 units came off capitals.

### Round 4: spacing by class

`specimens/display/round4/`. Capitals and diagonals lose 5 units a side, figures 6, lowercase 10; `f` gets 6 units
back on its right so its hook stops touching a following `g`. Same outlines as round 3. `VW` still meets at the
serifs. That pair is rare and Tiempos does the same; a kerning pass can open it later.

### Round 5: wider, like Anthropic Serif

`specimens/display/round5/`. Lucas found round 4 too narrow beside Anthropic Serif. Measured in the browser,
Anthropic's `n` is 642 units wide to our 547, `o` 578 to 538, `H` 854 to 710. A plain horizontal stretch would thicken
every stem, so the build now opens counters instead: 7% wider overall, then extra width inside each round letter's
counters. "Own your notes." went from 6.99 to 7.49 ems, against Anthropic's 7.51. Looking at it, the round letters were
right, but `w`, `y`, `v`, `r` and `t` stayed narrow next to the broad `n` and `o`, so the line looked uneven. Colour had
dropped a little (0.171) with the wider counters.

### Round 6: the narrow letters keep up

`specimens/display/round6/`. Diagonals, `s`, `r`, `t`, `z` and their capitals widen 2 to 8% by scale; weight 465 brings
the colour back to 0.173. Side by side with Anthropic at 76 px the proportions now match closely. Ours keeps its
sharper, shorter serifs, a bit more contrast and its own `a`, `g` and `y` tail. The word spaces, scaled with the wider
set, were now visibly wider than Anthropic's.

### Round 7: word space and O (current)

`specimens/display/round7/`. Word space down to 80% of the base; `O` and `Q` a little rounder. Same outlines otherwise.
In colour it sits between Anthropic Serif and Tiempos, in width with Anthropic, in x-height with Tiempos.

## 16 px

![Vaultite Display and Vaultite Text at 16 px, rendered at 1x](specimens/display/round7/native-16.png)

At 16 px, rendered at 1x with no resampling, Display still reads well: the taller x-height helps and the colour
matches Vaultite Text Regular. It is visibly tighter, though, and over a long paragraph Text Regular is the calmer
read. Display is for titles and short lines; Text stays the reading face. At 18 px Display is comfortable. The wider
set of round 7 helps here: at 16 px it reads less cramped than round 4 did.

## What's not done

The fonts are unhinted, and the character set leaves out accented letters, like Vaultite Text. There is one weight.
Nothing in the app or website uses Display yet. The spacing is algorithmic plus inherited kerning: a hand kerning pass
on capitals and diagonals is the next step if Lucas wants to ship it.

## Rebuild

```sh
uv venv /var/tmp/vaultite-astra-venv
VIRTUAL_ENV=/var/tmp/vaultite-astra-venv uv pip install -r design/typeface/requirements-astra.txt
cd design/typeface/tools
/var/tmp/vaultite-astra-venv/bin/python display_build.py --round 7
/var/tmp/vaultite-astra-venv/bin/python display_reference.py   # only to refresh the live captures
/var/tmp/vaultite-astra-venv/bin/python display_specimens.py --round round7 --final
/var/tmp/vaultite-astra-venv/bin/python display_check.py
```

`display_build.py --round N` rebuilds any round from its settings in `ROUNDS`; each round's folder keeps the exact
OTF it was proofed with.
