"""The shared display specimen: same rows, same CSS, for ours and for both live references."""
BG = '#f7f5f0'
INK = '#1c1d20'
P = 'Every note is a plain text file on your own computer.<br>Vaultite lets you and your AIs write in it, and it stays yours.'
# (size px, line-height, text)
ROWS = [
    (76, 1.12, 'Own your notes.'),
    (44, 1.2, 'agate gathering · Rhythm &amp; Quiet 2026'),
    (22, 1.45, P),
    (16, 1.55, P),
]
CSS = f'''#vd{{background:{BG};color:{INK};width:860px;padding:0;margin:0;-webkit-font-smoothing:antialiased}}
#vd .row{{white-space:nowrap;padding:10px 24px;font-kerning:normal;font-feature-settings:normal;letter-spacing:0;font-style:normal}}'''


def row_html(i, family, weight, extra=''):
    size, lh, text = ROWS[i]
    return f'<div class="row" id="row{i}" style="font-family:{family},serif;font-weight:{weight};font-size:{size}px;line-height:{lh};{extra}">{text}</div>'
