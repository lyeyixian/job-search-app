# /// script
# requires-python = ">=3.12"
# dependencies = ["pyyaml>=6.0"]
# ///
"""A stand-in for the render script of the real vault, for tests and local runs.

Usage, from the vault root:

    uv run tools/resume/render.py <dir>

It reads <dir>/resume.yaml and writes <dir>/resume.pdf. It prints the same messages as the real
script for the same faults, so the API reads both in the same way:

1. YAML that does not parse, or that is not a mapping.
2. The bullet check. This is the check of the real script, unchanged.
3. The page cap. The real script asks Typst for the page count. This script counts the entries
   and the bullets: more than 12 makes 2 pages.
4. A missing required key. The real script gets this message from Typst.

The PDF is one page with the name and the title line of the header on it. Typst does not make it.
"""

import re
import sys
from pathlib import Path
from typing import Any

import yaml

VAULT = Path(__file__).resolve().parents[2]
NOTE_DIRS = ("experience/roles", "experience/projects")
MAX_PAGES = 1
MAX_BULLETS = 10
LINES_ON_A_PAGE = 12
REQUIRED = ("header", "summary", "skills", "experience", "education")
REQUIRED_HEADER = ("name", "title_line", "location", "email")


def slugify(heading: str) -> str:
    lowered = heading.strip().lower()
    stripped = re.sub(r"[^a-z0-9\s-]", "", lowered)
    return re.sub(r"\s+", "-", stripped)


def achievement_slugs(note: Path) -> set[str]:
    slugs: set[str] = set()
    in_achievements = False
    for line in note.read_text(encoding="utf-8").split("\n"):
        if line.startswith("## "):
            in_achievements = line.removeprefix("## ").strip().lower() == "achievements"
        elif in_achievements and line.startswith("### "):
            slugs.add(slugify(line.removeprefix("### ")))
    return slugs


def load_achievements() -> dict[str, set[str]]:
    return {
        note.stem: achievement_slugs(note)
        for directory in NOTE_DIRS
        for note in sorted((VAULT / directory).glob("*.md"))
    }


def check_source(ref: Any, achievements: dict[str, set[str]]) -> str | None:
    if not isinstance(ref, str):
        return "not a string (a [[wikilink]] needs to be written bare)"
    note, hash_sign, heading = ref.partition("#")
    if not hash_sign:
        return "malformed-ref: no '#'"
    if note not in achievements:
        return "unknown-note"
    if heading not in achievements[note]:
        return "unknown-heading"
    return None


def bullet_failures(resume: dict[str, Any]) -> list[str]:
    achievements = load_achievements()
    failures: list[str] = []
    for section in ("experience", "projects"):
        for index, entry in enumerate(resume.get(section) or []):
            bullets = entry.get("bullets") or []
            if len(bullets) < 1 or len(bullets) > MAX_BULLETS:
                failures.append(f"  {section}.{index}: has {len(bullets)} bullets (1-{MAX_BULLETS})")
            for bullet_index, bullet in enumerate(bullets):
                ref = bullet.get("source") if isinstance(bullet, dict) else None
                reason = check_source(ref, achievements)
                if reason:
                    failures.append(f"  {section}.{index}.bullets.{bullet_index}: {ref} ({reason})")
    return failures


def missing_key(resume: dict[str, Any]) -> str | None:
    for key in REQUIRED:
        if key not in resume:
            return key
    header = resume["header"] if isinstance(resume["header"], dict) else {}
    for key in REQUIRED_HEADER:
        if key not in header:
            return key
    return None


def page_count(resume: dict[str, Any]) -> int:
    lines = 0
    for section in ("experience", "projects"):
        for entry in resume.get(section) or []:
            lines += 1 + len(entry.get("bullets") or [])
    return 1 if lines <= LINES_ON_A_PAGE else 2


def pdf_text(value: str) -> str:
    return value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def one_page_pdf(lines: list[str]) -> bytes:
    text = "".join(f"BT /F1 14 Tf 72 {720 - 24 * n} Td ({pdf_text(line)}) Tj ET\n" for n, line in enumerate(lines))
    stream = text.encode("latin-1", "replace")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"endstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{offset:010d} 00000 n \n".encode() for offset in offsets)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


def fail(message: str) -> None:
    print(message, file=sys.stderr)
    sys.exit(1)


def main() -> None:
    if len(sys.argv) != 2:
        fail("Usage: uv run tools/resume/render.py <dir containing resume.yaml>")
    directory = Path(sys.argv[1]).expanduser()
    yaml_path = directory / "resume.yaml"
    if not yaml_path.exists():
        fail(f"No resume.yaml in {directory}")

    try:
        resume = yaml.safe_load(yaml_path.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        fail(f"resume.yaml is not valid YAML:\n  {exc}")
    if not isinstance(resume, dict):
        fail("resume.yaml must be a mapping at the top level")

    failures = bullet_failures(resume)
    if failures:
        fail(f"{len(failures)} bullet problem(s):\n" + "\n".join(failures))

    key = missing_key(resume)
    if key:
        fail(f'Typst could not render resume.yaml:\n  error: dictionary does not contain key "{key}"')

    pages = page_count(resume)
    if pages > MAX_PAGES:
        fail(
            f"Resume renders to {pages} pages; the hard cap is {MAX_PAGES}. "
            "Cut content: drop projects first, then the weakest bullets on the oldest entries."
        )

    header = resume["header"]
    pdf_path = directory / "resume.pdf"
    pdf_path.write_bytes(one_page_pdf([str(header["name"]), str(header["title_line"])]))
    print(f"Wrote {pdf_path}")


if __name__ == "__main__":
    main()
