# Vaultite type

Vaultite's own typeface, drawn from scratch. Read `BRIEF.md` for what it is, `CRITIQUE.md` for how the proofs
went. Not used by the app or the site yet.

- `tools/`: the drawing code. Glyphs are built from the master's numbers (`masters.py`) with a few parts
  (`pen.py`: skeleton strokes with widths, stressed bowls, faceted serifs), unioned into clean outlines.
- `sources/`: the UFO sources, written by `tools/build.py` (open them in any UFO editor).
- `fonts/`: test fonts (OTF). Stage 1 only: not for shipping.
- `specimens/`: the proofs. The final set at the top, earlier rounds in `round1/`, `round2/` and `proofs/`.

## Build

```sh
python3 -m venv /tmp/vt && /tmp/vt/bin/pip install -r design/typeface/requirements.txt
/tmp/vt/bin/python design/typeface/tools/fetch_refs.py   # reference fonts for the comparisons (OFL, not committed)
/tmp/vt/bin/python design/typeface/tools/build.py       # sources and fonts
/tmp/vt/bin/python design/typeface/tools/specimens.py   # specimens (needs Chrome or Chromium)
```

Text in the specimens uses only drawn characters: the lowercase, A E H I L N O T V, 0 1 2 and `. , : - ’`.
