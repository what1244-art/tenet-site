"""사이트에 실제로 쓰인 글자만 담은 woff2 글꼴을 만든다.

  python3 _tools/build_fonts.py --src PretendardVariable.woff2

원본: PretendardVariable.woff2 (npm pretendard@1.3.9, dist/web/variable/woff2)
필요한 것: pip install fonttools brotli

모든 페이지의 글자와 site.js 가 화면에 넣는 문자열을 모아 원본 글꼴에서 그 글자만 추린다.
문구를 바꾸면 다시 실행해야 새 글자가 같은 글꼴로 보인다. 빠진 글자는 기기 글꼴로 나온다.
Pretendard 는 예약 글꼴명 조항이 있어 고친 파일의 내부 이름을 Tenet Sans 로 바꾼다.
"""
import argparse
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
PAGES = [ROOT / name for name in ("index.html", "privacy.html", "terms.html", "404.html")]
SCRIPT = ROOT / "assets" / "site.js"
OUT_DIR = ROOT / "assets" / "fonts"

SKIPPED_TAGS = frozenset(["script", "style", "template", "title"])
# 화면에 그대로 나오는 속성 (라이트박스 설명글, 입력칸 예시)
RENDERED_ATTRS = ("data-t", "data-msg", "placeholder")
# 글자 수가 적어 늘 넣어 두는 것: ASCII 전부와 자주 쓰는 문장부호
ALWAYS = "".join(chr(c) for c in range(0x20, 0x7F)) + "‘’“”·…–—〈〉「」『』×~※→←−✓✕⋮©+"

FONT = {
    "axis": {"wght": (400, 900)},
    "family": "Tenet Sans",
    "features": ["tnum"],
    "file": "tenet-sans.woff2",
}
KEPT_NAME_IDS = [0, 1, 2, 3, 4, 5, 6, 13, 14]


class PageText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skipping = 0
        self.chars = set()

    def handle_starttag(self, tag, attrs):
        attr_map = dict(attrs)
        for name in RENDERED_ATTRS:
            self.chars.update(attr_map.get(name) or "")
        if tag in SKIPPED_TAGS:
            self.skipping += 1

    def handle_endtag(self, tag):
        if tag in SKIPPED_TAGS and self.skipping:
            self.skipping -= 1

    def handle_data(self, data):
        if not self.skipping:
            self.chars |= {ch for ch in data if not ch.isspace()}


def js_strings(source):
    """site.js 의 작은따옴표 문자열 안 글자. 주석과 코드 자체는 뺀다."""
    without_comments = re.sub(r"/\*.*?\*/", "", source, flags=re.S)
    literals = re.findall(r"'((?:[^'\\\n]|\\.)*)'", without_comments)
    return {ch for literal in literals for ch in literal if not ch.isspace()}


def rename(font, family):
    """내부 이름을 바꿔 원래 글꼴과 다른 파일임을 밝힌다."""
    style = "Regular"
    postscript = family.replace(" ", "") + "-" + style
    values = {1: family, 3: postscript, 4: family, 6: postscript}
    names = font["name"]
    for record in list(names.names):
        if record.nameID in values:
            names.setName(values[record.nameID], record.nameID, record.platformID,
                          record.platEncID, record.langID)
        elif record.nameID in (16, 17, 25):
            names.removeNames(nameID=record.nameID)


def build(source, spec, chars, out_path):
    font = TTFont(source)
    cmap = font.getBestCmap()
    wanted = sorted(set(chars) | set(ALWAYS))
    missing = [ch for ch in wanted if ord(ch) not in cmap and ch not in ALWAYS]

    options = subset.Options()
    options.hinting = False
    options.notdef_outline = True
    options.name_IDs = KEPT_NAME_IDS
    options.layout_features = options.layout_features + spec["features"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=[ord(ch) for ch in wanted])
    subsetter.subset(font)
    # 글자를 먼저 추린 뒤 굵기 범위를 줄인다. 순서를 바꾸면 gvar 에 빈 글리프가 생겨 추리기가 실패한다
    instancer.instantiateVariableFont(font, spec["axis"], inplace=True)
    rename(font, spec["family"])
    font.flavor = "woff2"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    font.save(str(out_path))
    return len(font.getBestCmap()), out_path.stat().st_size, missing


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--src", required=True, type=Path, help="PretendardVariable.woff2")
    args = parser.parse_args()

    chars = js_strings(SCRIPT.read_text(encoding="utf-8"))
    for page_path in PAGES:
        page = PageText()
        page.feed(page_path.read_text(encoding="utf-8"))
        chars |= page.chars

    count, size, missing = build(args.src, FONT, chars, OUT_DIR / FONT["file"])
    print(f"{FONT['family']}: 쓰인 글자 {len(chars)}자 → 담긴 글자 {count}자, {size / 1024:.1f}KB")
    if missing:
        print(f"  원본 글꼴에 없는 글자: {''.join(missing)}", file=sys.stderr)
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
