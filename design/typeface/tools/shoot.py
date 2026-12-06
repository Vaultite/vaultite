"""Renders an HTML page to a PNG with headless Chrome (800 css px wide at 2x: a 1600 px image)."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
REFS = HERE / ".refs"
FONTS = HERE / "fonts"

CHROME = os.environ.get("VAULTITE_CHROME") or shutil.which("google-chrome") or "/opt/pw-browsers/chromium"

# Our test fonts, and the references they're judged beside (fetched by tools/fetch_refs.sh, never committed).
FACES = [
    ("VS Regular", FONTS / "VaultiteSerif-Regular.otf", 400),
    ("VS Light", FONTS / "VaultiteSerif-Light.otf", 400),
    ("VSans", FONTS / "VaultiteSans-Regular.otf", 400),
    ("PT Serif", REFS / "pt-serif/files/pt-serif-latin-400-normal.woff2", 400),
    ("Literata", REFS / "literata/files/literata-latin-400-normal.woff2", 400),
    ("Literata Light", REFS / "literata/files/literata-latin-300-normal.woff2", 400),
    ("Newsreader", REFS / "v-newsreader/files/newsreader-latin-opsz-normal.woff2", "200 800"),
    ("Instrument Serif", REFS / "instrument-serif/files/instrument-serif-latin-400-normal.woff2", 400),
    ("Geist", REFS / "geist-sans/files/geist-sans-latin-400-normal.woff2", 400),
    ("Inter", REFS / "inter/files/inter-latin-400-normal.woff2", 400),
]


def font_css() -> str:
    out = []
    for name, path, w in FACES:
        out.append(f"@font-face{{font-family:'{name}';src:url('{path.as_uri()}');font-weight:{w};}}")
    return "\n".join(out)


def shoot(html: str, png: Path, height: int, width: int = 800) -> None:
    with tempfile.TemporaryDirectory() as d:
        page = Path(d) / "page.html"
        page.write_text(html)
        png.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([
            CHROME, "--headless=new", "--no-sandbox", "--hide-scrollbars", "--disable-gpu",
            "--allow-file-access-from-files", f"--user-data-dir={d}/prof", "--force-device-scale-factor=2",
            f"--window-size={width},{height}", "--virtual-time-budget=4000", f"--screenshot={png}", page.as_uri(),
        ], check=True, capture_output=True)
