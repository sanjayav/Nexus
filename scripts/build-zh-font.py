#!/usr/bin/env python3
"""
Builds the self-hosted Simplified Chinese web font, "Nexus Sans SC".

Source   Noto Sans SC variable (wght), SIL Open Font License 1.1
         https://github.com/google/fonts/tree/main/ofl/notosanssc
Output   public/fonts/NexusSansSC-<slice>.woff2   one variable file per slice (weights 400-600)
         public/fonts/nexus-sans-sc.css           the @font-face rules with their unicode-range
         public/fonts/NexusSansSC-LICENSE.txt     the licence, shipped next to the files

Why slices: a browser downloads a font file only when the page shows a character inside that file's
`unicode-range`. The characters are split so an ordinary screen needs the first file or two:

  ui-1   CJK punctuation and full-width forms, plus the 500 Han characters used most in the product's own
         Chinese text (src/i18n/locales/zh/*.json, src/i18n/zh.json): about 94% of what the UI shows
  ui-2   every other Han character the product's own text uses
  l1-a…  the rest of GB 2312 level 1 (3,755 everyday characters): what users type
  l2-a…  GB 2312 level 2 (3,008 characters): names of people, places and companies

Latin letters and digits are left out on purpose: they come from Geist, which is first in the stack.

Run it again whenever the Chinese text changes a lot (a new character the UI uses would otherwise fall
through to ui-2 or a later slice, which still works but costs one more download):

  python3 -m venv .venv-fonts && .venv-fonts/bin/pip install fonttools brotli
  curl -L -o /tmp/NotoSansSC-wght.ttf 'https://github.com/google/fonts/raw/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf'
  curl -L -o /tmp/NotoSansSC-OFL.txt 'https://github.com/google/fonts/raw/main/ofl/notosanssc/OFL.txt'
  .venv-fonts/bin/python scripts/build-zh-font.py /tmp/NotoSansSC-wght.ttf /tmp/NotoSansSC-OFL.txt

File names are stable; bump FONT_VERSION (the ?v= on each URL) when the glyphs change so caches refetch.
"""
from __future__ import annotations

import collections
import glob
import json
import os
import shutil
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'fonts')
FAMILY = 'Nexus Sans SC'
FONT_VERSION = '1'
WEIGHTS = (400, 600)
UI_CORE = 500

# Punctuation and symbols every Chinese screen needs.
PUNCTUATION = (
    list(range(0x3000, 0x3040))  # CJK symbols and punctuation
    + list(range(0xFF01, 0xFF61))  # full-width ASCII variants
    + [0xFFE5, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x00B7, 0x2022]
)
# OpenType features kept: contextual punctuation spacing (text-spacing-trim reads halt/chws), locale forms.
FEATURES = ['ccmp', 'locl', 'kern', 'palt', 'halt', 'chws', 'vhal']


def ui_characters() -> collections.Counter:
    """Han characters in the product's own Chinese text, with their frequency."""
    count: collections.Counter = collections.Counter()

    def walk(value):
        if isinstance(value, str):
            count.update(ch for ch in value if '\u4e00' <= ch <= '\u9fff')
        elif isinstance(value, dict):
            for v in value.values():
                walk(v)
        elif isinstance(value, list):
            for v in value:
                walk(v)

    files = glob.glob(os.path.join(ROOT, 'src/i18n/locales/zh/*.json')) + [os.path.join(ROOT, 'src/i18n/zh.json')]
    for path in files:
        with open(path, encoding='utf-8') as fh:
            walk(json.load(fh))
    return count


def gb2312(first: int, last: int) -> list[int]:
    """Code points of the GB 2312 rows first..last (0xB0-0xD7 is level 1, 0xD8-0xF7 level 2)."""
    out = []
    for hi in range(first, last + 1):
        for lo in range(0xA1, 0xFF):
            try:
                out.append(ord(bytes([hi, lo]).decode('gb2312')))
            except UnicodeDecodeError:
                pass
    return out


def chunks(items: list[int], n: int) -> list[list[int]]:
    items = sorted(items)
    size = -(-len(items) // n)
    return [items[i : i + size] for i in range(0, len(items), size)]


def unicode_range(cps: list[int]) -> str:
    cps = sorted(set(cps))
    spans, start, prev = [], cps[0], cps[0]
    for cp in cps[1:]:
        if cp != prev + 1:
            spans.append((start, prev))
            start = cp
        prev = cp
    spans.append((start, prev))
    return ', '.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in spans)


def build(source: str, licence: str) -> None:
    count = ui_characters()
    ranked = [ord(ch) for ch, _ in count.most_common()]
    ui1 = PUNCTUATION + ranked[:UI_CORE]
    ui2 = ranked[UI_CORE:]
    seen = set(ui1) | set(ui2)
    level1 = [cp for cp in gb2312(0xB0, 0xD7) if cp not in seen]
    seen |= set(level1)
    level2 = [cp for cp in gb2312(0xD8, 0xF7) if cp not in seen]

    slices: list[tuple[str, list[int]]] = [('ui-1', ui1), ('ui-2', ui2)]
    # Small slices: one unusual character in a name then costs about 110-140 KB, not a quarter of the font.
    slices += [(f'l1-{"abcdef"[i]}', part) for i, part in enumerate(chunks(level1, 6))]
    slices += [(f'l2-{"abcdef"[i]}', part) for i, part in enumerate(chunks(level2, 6))]

    os.makedirs(OUT, exist_ok=True)
    for old in glob.glob(os.path.join(OUT, 'NexusSansSC-*.woff2')):
        os.remove(old)

    rules, total = [], 0
    for name, cps in slices:
        font = TTFont(source)
        cmap = font.getBestCmap()
        cps = [cp for cp in cps if cp in cmap]
        options = subset.Options()
        options.layout_features = FEATURES
        options.hinting = False
        options.desubroutinize = True
        options.name_IDs = [1, 2, 4, 6]
        options.notdef_outline = True
        options.drop_tables += ['DSIG', 'vhea', 'vmtx', 'VORG', 'BASE', 'STAT']
        sub = subset.Subsetter(options)
        sub.populate(unicodes=cps)
        sub.subset(font)
        instancer.instantiateVariableFont(font, {'wght': WEIGHTS}, inplace=True)
        # The OFL asks modified versions not to use a reserved name; the subset takes the product's own name.
        for record in font['name'].names:
            if record.nameID in (1, 4):
                record.string = FAMILY
            elif record.nameID == 6:
                record.string = FAMILY.replace(' ', '')
        font.flavor = 'woff2'
        file = f'NexusSansSC-{name}.woff2'
        path = os.path.join(OUT, file)
        font.save(path)
        size = os.path.getsize(path)
        total += size
        print(f'{file:28} {len(cps):5} characters {size / 1024:8.1f} KB')
        rules.append(
            '@font-face {\n'
            f"  font-family: '{FAMILY}';\n"
            '  font-style: normal;\n'
            f'  font-weight: {WEIGHTS[0]} {WEIGHTS[1]};\n'
            '  font-display: swap;\n'
            f"  src: url('/fonts/{file}?v={FONT_VERSION}') format('woff2');\n"
            f'  unicode-range: {unicode_range(cps)};\n'
            '}\n'
        )

    header = (
        '/* Nexus Sans SC: a subset of Noto Sans SC (SIL OFL 1.1, see NexusSansSC-LICENSE.txt).\n'
        ' * Generated by scripts/build-zh-font.py. Do not edit by hand.\n'
        ' * Loaded only when the page language is Chinese (see the script in index.html). */\n'
    )
    with open(os.path.join(OUT, 'nexus-sans-sc.css'), 'w', encoding='utf-8') as fh:
        fh.write(header + ''.join(rules))
    shutil.copyfile(licence, os.path.join(OUT, 'NexusSansSC-LICENSE.txt'))
    print(f'total {total / 1024:.1f} KB in {len(slices)} files')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('usage: build-zh-font.py <NotoSansSC[wght].ttf> <OFL.txt>')
    build(sys.argv[1], sys.argv[2])
