"""Fetches the comparison fonts (all OFL) from npm into design/typeface/.refs, which git ignores."""
from __future__ import annotations

import shutil
import subprocess
import tarfile
import tempfile
from pathlib import Path

REFS = Path(__file__).resolve().parent.parent / ".refs"
PACKAGES = {
    "@fontsource/pt-serif": "pt-serif", "@fontsource/literata": "literata",
    "@fontsource/instrument-serif": "instrument-serif", "@fontsource/geist-sans": "geist-sans",
    "@fontsource/inter": "inter", "@fontsource-variable/newsreader": "v-newsreader",
}


def main() -> None:
    REFS.mkdir(exist_ok=True)
    for pkg, folder in PACKAGES.items():
        with tempfile.TemporaryDirectory() as d:
            name = subprocess.run(["npm", "pack", pkg, "--silent", "--pack-destination", d], check=True,
                                  capture_output=True, text=True).stdout.strip().splitlines()[-1]
            with tarfile.open(Path(d) / name) as tar:
                tar.extractall(d, filter="data")
            shutil.rmtree(REFS / folder, ignore_errors=True)
            shutil.move(str(Path(d) / "package"), REFS / folder)
        print("fetched", pkg)


if __name__ == "__main__":
    main()
