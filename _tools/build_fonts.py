"""사이트에 실제로 쓰인 글자만 담은 woff2 글꼴 두 개를 만든다.

  python3 _tools/build_fonts.py --display-src Hahmlet[wght].ttf --body-src PretendardVariable.woff2

원본: Hahmlet[wght].ttf (github.com/google/fonts, ofl/hahmlet, 커밋 afb3b94)
      PretendardVariable.woff2 (npm pretendard@1.3.9, dist/web/variable/woff2)
필요한 것: pip install fonttools brotli

index.html 의 글자를 제목용(Hahmlet)과 본문용(Pretendard)으로 나누고, 나머지 페이지와
site.js 가 화면에 넣는 문자열을 본문용에 더한 뒤 원본 글꼴에서 그 글자만 추린다.
문구를 바꾸면 다시 실행해야 새 글자가 같은 글꼴로 보인다. 빠진 글자는 기기 글꼴로 나온다.
Pretendard 는 예약 글꼴명 조항이 있어 고친 파일의 내부 이름을 Tenet Sans/Serif 로 바꾼다.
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
MAIN_PAGE = ROOT / "index.html"
OTHER_PAGES = [ROOT / "privacy.html", ROOT / "terms.html", ROOT / "404.html"]
SCRIPT = ROOT / "assets" / "site.js"
OUT_DIR = ROOT / "assets" / "fonts"

VOID_TAGS = frozenset(
    "area base br col embed hr img input link meta source track wbr".split()
)
SKIPPED_TAGS = frozenset(["script", "style", "template", "title"])
# 화면에 그대로 나오는 속성 (라이트박스 설명글, 입력칸 예시)
RENDERED_ATTRS = ("data-t", "placeholder")
# 글자 수가 적어 늘 넣어 두는 것: ASCII 전부와 자주 쓰는 문장부호
ALWAYS = "".join(chr(c) for c in range(0x20, 0x7F)) + "‘’“”·…–—〈〉「」『』×~※→←−✓✕⋮©"

FONTS = {
    "display": {
        "axis": {"wght": (700, 800)},
        "family": "Tenet Serif",
        "features": [],
        "file": "tenet-serif.woff2",
    },
    "body": {
        "axis": {"wght": (400, 900)},
        "family": "Tenet Sans",
        "features": ["tnum"],
        "file": "tenet-sans.woff2",
    },
}
KEPT_NAME_IDS = [0, 1, 2, 3, 4, 5, 6, 13, 14]


def is_display(stack):
    """site.css 에서 var(--disp) 를 쓰는 요소 안의 글자인지 가장 가까운 조상부터 따진다."""
    for depth in range(len(stack) - 1, -1, -1):
        tag, classes = stack[depth]
        outer = stack[:depth]
        parent_tag = outer[-1][0] if outer else ""

        def inside(name):
            return any(name in ancestor_classes for _, ancestor_classes in outer)

        if tag == "small":
            return False
        if tag == "h3" and (inside("step") or inside("foot")):
            return False
        if tag in ("h1", "h2", "h3"):
            return True
        if "mk" in classes or "tel" in classes or "lv" in classes:
            return True
        if tag == "dt" and inside("svc"):
            return True
        if tag == "b" and parent_tag == "header" and inside("sheet"):
            return True
        if tag == "p" and parent_tag == "blockquote":
            return True
        if tag == "b" and inside("team"):
            return True
    return False


class PageText(HTMLParser):
    def __init__(self, split_display):
        super().__init__(convert_charrefs=True)
        self.split_display = split_display
        self.stack = []
        self.display = set()
        self.body = set()

    def handle_starttag(self, tag, attrs):
        attr_map = dict(attrs)
        for name in RENDERED_ATTRS:
            self.body.update(attr_map.get(name) or "")
        if tag not in VOID_TAGS:
            self.stack.append((tag, frozenset((attr_map.get("class") or "").split())))

    def handle_endtag(self, tag):
        for depth in range(len(self.stack) - 1, -1, -1):
            if self.stack[depth][0] == tag:
                del self.stack[depth:]
                return

    def handle_data(self, data):
        if any(tag in SKIPPED_TAGS for tag, _ in self.stack):
            return
        chars = {ch for ch in data if not ch.isspace()}
        if self.split_display and is_display(self.stack):
            self.display |= chars
        else:
            self.body |= chars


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
    parser.add_argument("--display-src", required=True, type=Path, help="Hahmlet[wght].ttf")
    parser.add_argument("--body-src", required=True, type=Path, help="PretendardVariable.woff2")
    args = parser.parse_args()

    main_page = PageText(split_display=True)
    main_page.feed(MAIN_PAGE.read_text(encoding="utf-8"))
    body_chars = set(main_page.body) | js_strings(SCRIPT.read_text(encoding="utf-8"))
    for page_path in OTHER_PAGES:
        page = PageText(split_display=False)
        page.feed(page_path.read_text(encoding="utf-8"))
        body_chars |= page.body

    jobs = [
        ("제목", args.display_src, FONTS["display"], main_page.display),
        ("본문", args.body_src, FONTS["body"], body_chars),
    ]
    failed = False
    for label, source, spec, chars in jobs:
        count, size, missing = build(source, spec, chars, OUT_DIR / spec["file"])
        print(f"{label} {spec['family']}: 쓰인 글자 {len(chars)}자 → 담긴 글자 {count}자, {size / 1024:.1f}KB")
        if missing:
            failed = True
            print(f"  원본 글꼴에 없는 글자: {''.join(missing)}", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
