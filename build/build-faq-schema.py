#!/usr/bin/env python3
"""
Generate the FAQPage JSON-LD for /faq/ directly from the visible Q&A markup.

Why: Google penalizes (and ignores) FAQ schema whose answerText doesn't match
what a user actually sees on the page. Hand-maintaining two copies guarantees
drift. This derives one from the other.

Run from repo root after editing faq/index.html:
    python3 build/build-faq-schema.py

Idempotent — safe to re-run. Replaces whatever is currently between the
FAQ_JSONLD markers.
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FAQ = ROOT / "faq" / "index.html"

START = "<!-- FAQPage schema (generated from the visible Q&A below — do not hand-edit) -->"
PLACEHOLDER = "<!--FAQ_JSONLD-->"
BEGIN_MARK = "<!--FAQ_JSONLD:BEGIN-->"
END_MARK = "<!--FAQ_JSONLD:END-->"


def strip_tags(fragment: str) -> str:
    """Flatten inner HTML to the plain text a reader sees."""
    text = re.sub(r"<!--.*?-->", "", fragment, flags=re.S)
    text = re.sub(r"<br\s*/?>", " ", text)
    text = re.sub(r"</p>\s*<p[^>]*>", " ", text)
    text = re.sub(r"</li>", " ", text)
    text = re.sub(r"</a>\s*<a", "</a> <a", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def extract_div_inner(src: str, open_tag: str, start: int) -> tuple[str, int]:
    """Return inner HTML of a nested <div> that begins at start, plus the end index."""
    i = start + len(open_tag)
    depth = 1
    while i < len(src) and depth:
        next_open = src.find("<div", i)
        next_close = src.find("</div>", i)
        if next_close == -1:
            raise ValueError("unclosed <div class=\"a\">")
        if next_open != -1 and next_open < next_close:
            depth += 1
            i = next_open + 4
        else:
            depth -= 1
            if depth == 0:
                return src[start + len(open_tag) : next_close], next_close + len("</div>")
            i = next_close + len("</div>")
    raise ValueError("unclosed <div class=\"a\">")


def extract_pairs(src: str) -> list[tuple[str, str]]:
    """Read visible Q&A from either the legacy h3 markup or the accordion markup."""
    legacy = re.findall(
        r'<h3 class="q">(.*?)</h3>\s*<div class="a">(.*?)</div>',
        src,
        flags=re.S,
    )
    if legacy:
        return legacy

    pairs: list[tuple[str, str]] = []
    for match in re.finditer(r'<span class="q">(.*?)</span>', src, flags=re.S):
        open_tag = '<div class="a">'
        a_start = src.find(open_tag, match.end())
        if a_start == -1:
            continue
        inner, _ = extract_div_inner(src, open_tag, a_start)
        pairs.append((match.group(1), inner))
    return pairs


def main() -> int:
    src = FAQ.read_text(encoding="utf-8")

    pairs = extract_pairs(src)
    if not pairs:
        print("ERROR: no Q&A pairs found — did the markup change?", file=sys.stderr)
        return 1

    entities = []
    for raw_q, raw_a in pairs:
        q, a = strip_tags(raw_q), strip_tags(raw_a)
        if not q or not a:
            print(f"ERROR: empty question or answer near: {q[:60]!r}", file=sys.stderr)
            return 1
        entities.append(
            {
                "@type": "Question",
                "name": q,
                "acceptedAnswer": {"@type": "Answer", "text": a},
            }
        )

    names = [e["name"] for e in entities]
    dupes = {n for n in names if names.count(n) > 1}
    if dupes:
        print(f"ERROR: duplicate questions: {sorted(dupes)}", file=sys.stderr)
        return 1

    payload = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "url": "https://www.trainingzoneutah.com/faq/",
        "name": "Training Zone — Frequently Asked Questions",
        "mainEntity": entities,
    }

    block = (
        f"{BEGIN_MARK}\n"
        '<script type="application/ld+json">\n'
        f"{json.dumps(payload, indent=2, ensure_ascii=False)}\n"
        "</script>\n"
        f"{END_MARK}"
    )

    if BEGIN_MARK in src:
        out = re.sub(
            re.escape(BEGIN_MARK) + r".*?" + re.escape(END_MARK),
            lambda _: block,
            src,
            flags=re.S,
        )
    elif PLACEHOLDER in src:
        assert src.count(PLACEHOLDER) == 1
        out = src.replace(PLACEHOLDER, block)
    else:
        print("ERROR: no placeholder or existing block to replace.", file=sys.stderr)
        return 1

    FAQ.write_text(out, encoding="utf-8")
    print(f"OK — wrote {len(entities)} Q&A pairs into faq/index.html")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
