"""Make the zip that Azure runs. Never includes secrets, caches, tests or anyone's reading data.

    uv run python scripts/make_zip.py                   writes backend-code.zip to the temp folder and prints its path
    uv run python scripts/make_zip.py C:/some/file.zip  or to a path you choose
"""

import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOLDERS = ("app", "scripts", "data/i18n")
FILES = ("requirements.txt", "pyproject.toml", "uv.lock")
SKIP = {"__pycache__", ".venv", ".cache", "tests"}


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / "backend-code.zip"
    paths = [ROOT / f for f in FILES]
    for folder in FOLDERS:
        paths += [p for p in (ROOT / folder).rglob("*") if p.is_file() and not SKIP & set(p.relative_to(ROOT).parts)]
    paths = [p for p in paths if p.exists() and not p.name.startswith(".env") and p.suffix != ".pyc" and p.name != "desktop.ini"]
    # pictures the books need stay on disk even with MongoDB; the JSON beside them is somebody's data
    paths += [p for p in (ROOT / "data/books").glob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(paths):
            z.write(p, p.relative_to(ROOT).as_posix())
    print(f"{out}  {len(paths)} files, {out.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
