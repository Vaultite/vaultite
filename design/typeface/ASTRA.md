# Astra · type direction, 5 December 2026

## Diagnosis before drawing

Lucas is right. Stage 1 is uncanny because it approximates the signs of a typeface without making their optical relationships agree. The earlier critique's claim that the result was already “warm, sturdy, low contrast” is not supported by its own proofs. A recognizable alphabet is not yet a convincing text face.

- **Proportions.** The 540-unit x-height dominates the 720-unit capitals. Tall, narrow counters in `n/h` sit beside broad, nearly geometric `o`, while `a` has an almost circular bottom and `g` a tiny, vertical upper counter. `m` inherits two mechanically repeated arches. The alphabet has several incompatible internal scales.
- **Modulation.** The nominal 90/40 and 52/22 stroke ratios hide much larger local changes. A stroke swept between skeleton nodes pinches at a shoulder then fattens abruptly at a side. `n` has a black right shoulder and a pale join; `c/e/s` have inconsistent terminal mass. Mathematical stroke width is not optical weight.
- **Curve tension.** Four-extreme superellipses make bowls too symmetrical; the centreline rails make shoulders balloon. `o` is evenly inflated; `a` is a circle attached to a hook; the lower `g` loop is a horizontal rubber ring. There is little of the gradual, asymmetric movement that gives a good text serif life.
- **Serif joins.** The straight two-facet feet create little polygonal elbows at the stem. Their undersides are rigid, their tips sharp, their upper joins abrupt. The steep head flags on `n/i/l` belong to another vocabulary. At 76 px the construction is conspicuous; at 16 px it produces alternating dark feet and weak joins.
- **a.** The upper hook is too round and detached in character from the circular lower bowl. The triangular sliced end looks bitten off. Its lower counter and right foot do not balance the mass at the crown.
- **g.** The narrow upper bowl, sideways lower ellipse, kinked left link, and large stone ear compete. The ear reads as a tab stuck to the outline, not the end of a stroke. This is the most conspicuously synthetic letter.
- **t.** A thin flag rises above a blunt horizontal crossbar. Below, the long hooked foot changes direction too abruptly. It looks like a sans `t` with a triangular hat, rather than a serif letter born from the same pen as `n`.
- **e.** The bar is a shelf across an egg. The right end is vertical and heavy; the lower diagonal cut creates a second, unrelated terminal. The aperture is squeezed between them. Opening a counter with a rectangle is not the same as drawing an open letter.
- **i/j and punctuation.** The pointed gems are oversized logos. `i`'s dot has a different centre of gravity from its stem; full stops descend into little diamonds. In text they sparkle and interrupt reading. The stone ear and gems should go, completely.
- **Other telling letters.** `k` still has a dark joint, `w` reveals overlapping repeated `v`s, `z` is rigidly barred, and `y`'s delicate descending stroke feels grafted onto its upper diagonal. `I/L` crowd beside the generous round capitals. These are drawing problems, not problems kerning alone can cure.
- **16 px rhythm.** `n/o` do not carry equal apparent width or colour; `r/t/f/j` open holes, `k/g` make spots. The font has no kerning table. The 16 px note proof is readable, but repeated small disruptions make it tiring. The old screenshots are 2×: inspect at half image size to judge actual text size.
- **76 px rhythm.** The hero exaggerates the narrow arches, broad `O`, angular `w` joint and spindly `y`. The diamond full stop is a distraction. Loose internal spacing plus a negative CSS tracking value is not optical spacing.
- **Light versus Regular.** Widening the Light's counters while nearly halving the strokes changes both silhouette and texture. Fine 22-unit hairlines and very small feet become brittle. Regular looks assembled and black at the joins; Light looks wire-drawn. They do not feel like two optical cuts of one voice.

## Decision

Rebuild on **Source Serif 4**, under the SIL Open Font License. Its curves, differentiated proportions, complete figures, punctuation and spacing offer a credible starting point. Use its small/text optical region for both cuts; the large-display extreme is too contrasty for this brief. Make a restrained Vaultite adaptation through proportion changes, redrawn signature contours, spacing and pair corrections. Retain soft joins and ordinary dots. The family is **Vaultite Text**, explicitly a Source Serif 4 derivative, not an original alphabet drawn from nothing.

Why this foundation: Literata is attractive but its broad, assertive feet and strongly literary texture are more present than the requested calm voice. Newsreader's display end is too fine and gestural; it remains a useful, explicitly approximate Tiempos stand-in. Crimson Pro is more calligraphic and old-style. Source Serif's optical axis lets us keep the Light's thin strokes supported while retaining a coherent relationship to the Regular. No claim that it shares a skeleton with the unfinished Stage 1 Sans: that project needs its own redesign.

The user's permission to use an OFL foundation supersedes the original brief's “from scratch” requirement. Adobe's original notice and Reserved Font Name `Source` are retained in the upstream licence, but are not used in the derivative family, style or PostScript names. Anthropic and Klim are visual references only: no proprietary font files are saved, parsed, traced or used as build inputs.

## Reference observation and revisions


### Live references

Observed [Anthropic](https://www.anthropic.com/) in an isolated headless browser. The page's computed families were `anthropicSerif` and `anthropicSans`; both were loaded before the raster reference was captured. The small-size serif has supported thin strokes, firm feet and compact counters; the sans has compact, unshowy proportions. These are observations, not a claim of a common outline skeleton. `reference/anthropic-type.png` renders our specimen words in the live page's already loaded fonts; it is a raster comparison only. The font resources were never saved or inspected. Claude.ai presented a security-verification screen; no authenticated reply specimen was available.

Also looked at [Applied Compute](https://appliedcompute.com/): its live `tiemposHeadline` has full curves, short sharp feet and close but deliberate spacing. Newsreader remains only an approximation in the comparison. Captures and the browser's font-status evidence are in `specimens/astra/reference/`.

### Round 0 review → revision 1

Personally inspected all eight PNGs in `round0/`: dark and light heroes, note, signatures, comparison, alphabet, controls, before/after.

- The base fixes the most damaging structural errors immediately: `n/o` colour is steadier, the diagonal letters belong together, figures and punctuation look like text rather than symbols.
- The Light is still too wire-like, particularly the `s` ends, the `r` and the title on white. Move from weight 300 / optical size 28 to 315 / 22. This supports the thin strokes instead of merely thickening a display skeleton.
- The stock `a` has a prominent drop terminal and a very steep bowl entry. Draw a calmer upper hook and a broader, less teardrop-like lower counter. Keep the returning right exit small.
- The stock `g` ear is still a rectangular flag. Replace it with a short curved ear; keep the convincing upstream bowls and link.
- Redraw `t` with a less tilted crown and a smooth returning foot. Open `e` at its lower exit without sacrificing its crossbar.
- The signature layout lets `g`'s descender hit its caption. Increase its line box; this is a proof-layout defect, not a reason to shorten the glyph.
- Keep the inherited control spacing as the starting point, with small local sidebearing changes. Do not apply wholesale negative tracking to solve local pairs.

### Round 1 review → revision 2

Personally inspected all eight PNGs in `round1/` as well, including the figure/punctuation lines and both control alphabets.

- Keep the redrawn `a`: its open upper hook is less assertive than the stock drop, and the counter now feels full rather than pinched. Its right side is slightly crowded in the control strings. Give it four more units of right breathing room and one on the left.
- Keep the small `g` ear. It now ends as a stroke, without a badge. The inherited two-storey link is recognizably related to the rest of the foundation; do not replace it with another geometrical loop.
- `t` is coherent, but its crown is a touch too tall and its right spacing is mean in `ntn`. Lower the crown ten units and return four units to the right sidebearing.
- `e`'s exit improvement is subtle at text size. Lift the exit another seven units, carrying the handles with it.
- The Light is improved but remains too pale on the light hero and on its small-size diagnostic rows. Use weight 325 / optical size 18, with matching increases in the explicitly drawn `a/t` stems. Regular moves from 400 to 410 for slightly firmer small-size colour.
- The `r` is too eager to tuck into the following letter, especially `ry`. Restore four units to its right sidebearing and halve that pair's extra correction. Return a little room to `f` too.
- `To/Ta/Te` are a touch pinched beside the neutral H/O controls. Ease those pairs by six units; ease `Va` by four. Keep the baseline `n/o/H/O` rhythm.
- Signature captions no longer collide with descenders. The hero crop now matches the original proof's bottom clearance.

This round is deliberately conservative. The strongest character is the even texture, not an additional motif.

### Final review and delivered scope

Inspected every final PNG: `hero-dark`, `hero-light`, `note-light`, `signatures`, `compare-light`, `alphabet`, `control`, `before-after`, and the native-resolution `native-1x` proof. The final second revision lives directly in `specimens/astra/`; round 0 and round 1 remain alongside it.

The Light now has enough substance on white and dark backgrounds. Its `t` is less tall, the word `notes` has a steadier centre, and its round full stop belongs to the line. Regular holds a more even grey at 16 px: the `a/g` no longer flash as different construction systems. `n/o` and `H/O` controls carry consistent spacing; the strong capital pairs are close without visually closing up. All ten figures and all capitals were inspected. The 1× proof confirms that the 16 px text is not merely attractive when enlarged. The 13 px row is a diagnostic boundary, not the recommended main reading size.

Delivered **Regular text** and **Light display**, 140 glyphs / 119 encoded characters each: all lowercase, all uppercase, figures 0–9, printable ASCII punctuation and selected typographic punctuation. Every included outline receives the new horizontal/vertical proportions; `n/h/u/m/r`, `a/e/g/o/O` also get individual width corrections. This is explicitly an adaptation: `a/t` are newly drawn, `g` has a newly drawn ear, `e` has edited exit points; the remaining skeletons, serif joins, figures and punctuation are retained from the OFL foundation and proportioned to the cuts. “Ours” describes the edited family and its decisions, not an invented claim of sole authorship.

Final geometry: 0.965 horizontal × 1.045 vertical before optical width corrections. Actual flat x-heights are 508 (Regular) and 499 (Light), with round tops at 521 / 513; cap heights 700 / 703. The modest optical difference is inherited from the chosen optical/weight region, rather than forcing every letter to one numerical height. These measured flat heights are recorded in the fonts’ metadata. Ascender 780, descender −260; common 1000/−300 line metrics. Regular uses foundation coordinates 410 / 16; Light 325 / 18. Custom `a/t` stems were matched to those optical cuts. The UFOs contain editable contours, metrics, provenance and kerning dictionaries. The font inputs are vendored, checksummed and reproducible without fetching a font during build.

Regular contains 3,371 nonzero-or-explicit editable kerning pairs; Light 4,310. These are predominantly inherited and compensated pairs, plus a small explicit optical revision, not thousands of manually designed exceptions. Browser measurements verify that `To`, `Ta`, `AV`, `Va` actually kern in each compiled OTF. The renderer checks the loaded comparison families and horizontal overflow. All proof PNGs are at most 1600 px wide.

The deliberately limited proof character set avoids pretending that inherited accented composites have been redrawn to match the new `a/e`. Extending accents, italics, weights, language coverage, ligatures, and low-resolution Windows hinting is future production work. This draft does not install the fonts or change the app. The old Serif and unfinished Sans remain intact as evidence. Quality has improved by keeping good structure and making fewer, better decisions; the gem narrative has been retired.
