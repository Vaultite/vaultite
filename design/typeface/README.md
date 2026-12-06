# Vaultite type

**Vaultite Display** is the display cut: darker, tighter, a taller x-height and shorter serifs, made to sit beside Anthropic Serif and Tiempos Headline, with Anthropic Serif's wider set. Read [DISPLAY.md](DISPLAY.md) for the seven rounds and the side-by-side; fonts in `fonts/display/`, the editable UFO in `sources/display/`, proofs in `specimens/display/`. Use it from about 20 px up; Vaultite Text stays the reading face.

The current design round is **Vaultite Text**, Astra's explicitly OFL-derived adaptation of Source Serif 4. Start with [ASTRA.md](ASTRA.md) for the blunt Stage 1 diagnosis, the foundation decision, and two documented critique-and-revise rounds. This is a design proof; the app and website do not use it yet.

Best proofs:

- [Hero, dark](specimens/astra/hero-dark.png): Light at 76 px, Regular at 21 px.
- [Note, light](specimens/astra/note-light.png): Light title, Regular reading text.
- [Comparison](specimens/astra/compare-light.png): Anthropic Serif and Sans, PT Serif, Literata, Newsreader, Instrument Serif, Geist, and Inter.
- [Before/after](specimens/astra/before-after.png), [signature letters](specimens/astra/signatures.png), [alphabet and figures](specimens/astra/alphabet.png), [spacing controls](specimens/astra/control.png), [native 1× proof](specimens/astra/native-1x.png).

The other proofs are 2× browser screenshots, at most 1600 px wide. View at half image width for actual CSS size. `native-1x.png` is rendered at 1×, rather than downsampled. `specimens/astra/round0/` and `round1/` preserve the earlier proofs and their exact font binaries. The final second revision is at the top of `specimens/astra/`; current OTFs live in `fonts/astra/` and editable UFOs in `sources/astra/`.

## What was adapted

Both cuts include a–z, A–Z, 0–9, all printable ASCII punctuation and a small typographic punctuation set. Every outline receives the new proportions; selected letters get optical width and sidebearing adjustments. `a` and `t` are redrawn contours, `g` has a redrawn ear, and `e` has a revised exit. The remaining curves, serifs, figures and punctuation are adapted from the foundation, not claimed as original drawings. The 119 encoded characters deliberately exclude accented alphabets until the revised base letters can be propagated and proofed consistently. The 140 glyphs include upstream layout alternates retained by subsetting; the new fonts enable kerning only, with no inherited ligature substitutions.

Regular is based at weight 410 / optical size 16; Light at 325 / 18. Their common proportions keep Light supported rather than spindly. They are separate static optical cuts, not interpolation-compatible masters. Kerning starts with upstream pairs compensated for changed sidebearings, followed by explicit optical corrections. The UFO dictionaries remain editable.

The font binaries, UFOs and Astra font drawing code are licensed under the [SIL OFL 1.1](OFL-VaultiteText.txt). Retain that notice when redistributing them. See [upstream provenance](upstream/source-serif-4/PROVENANCE.md) for the vendored input, SHA-256 and Adobe's original Reserved Font Name notice. The derivative is named **Vaultite Text**; it is not branded Source, Anthropic or Tiempos.

Anthropic appears as raster-only text rendered by its own public website. No proprietary outlines or font files are saved, traced, parsed or used in the build. Claude.ai's isolated browser session met a verification screen, so the specimen makes no claim to be an authenticated reply capture. Newsreader is labelled as an approximate Tiempos stand-in, not as Tiempos itself.

## Rebuild Astra

```sh
python3 -m venv /tmp/vaultite-astra-venv
/tmp/vaultite-astra-venv/bin/pip install -r design/typeface/requirements-astra.txt
/tmp/vaultite-astra-venv/bin/python design/typeface/tools/astra_build.py --round 2
npm_config_cache=/tmp/vaultite-astra-npm /tmp/vaultite-astra-venv/bin/python design/typeface/tools/fetch_refs.py
/tmp/vaultite-astra-venv/bin/python design/typeface/tools/astra_specimens.py --round round2
/tmp/vaultite-astra-venv/bin/python design/typeface/tools/astra_check.py
```

Rendering uses an isolated **headless** installed Chrome, with audio muted by Playwright; no browser window or personal profile. The reference raster is committed, so rerendering the comparisons does not require contacting Anthropic. To refresh it intentionally, run `tools/astra_reference.py`; it only observes and captures the live page. Rebuild earlier font cuts with `--round 0` / `--round 1` before rendering the corresponding proof round. The archived OTFs preserve the exact fonts used in the original rounds.

`browser-kerning.json` records measured kerned/unkerned browser widths. `render.json` records loaded fonts, image scale and overflow checks. These do not replace visual judgement; every proof in all three rounds was inspected.

## Stage 1 archive

[BRIEF.md](BRIEF.md) and [CRITIQUE.md](CRITIQUE.md) preserve the original procedural direction and its earlier assessments. The original `tools/build.py`, drawing primitives, `sources/VaultiteSerif-*.ufo`, `fonts/VaultiteSerif-*.otf`, unfinished Sans, and top-level specimens remain as historical evidence. Astra supersedes the original “from scratch” direction with Lucas's explicit permission to use an OFL foundation. The Sans and Mono are outside this round; no claim of a shared skeleton with them is made.
