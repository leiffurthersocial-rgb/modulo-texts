"""Fetches the document fonts and writes them to public/fonts.

The PDF engine needs OpenType files. The editor uses WOFF2 copies of the same files, so text has the
same shapes and widths in both. Only needed when changing fonts:

    pip install fonttools brotli && python3 scripts/build-fonts.py
"""
import io
import pathlib
import urllib.parse
import urllib.request

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

OUT = pathlib.Path(__file__).parent.parent / "public" / "fonts"
RAW = "https://raw.githubusercontent.com"
TYPST = f"{RAW}/typst/typst-assets/main/files/fonts"
SERIF = f"{RAW}/adobe-fonts/source-serif/release/OTF"
SANS = f"{RAW}/adobe-fonts/source-sans/release/OTF"
STIX = f"{RAW}/google/fonts/main/ofl/stixtwotext"

STATIC = {
    "LibertinusSerif-Regular.otf": f"{TYPST}/LibertinusSerif-Regular.otf",
    "LibertinusSerif-Bold.otf": f"{TYPST}/LibertinusSerif-Bold.otf",
    "LibertinusSerif-Italic.otf": f"{TYPST}/LibertinusSerif-Italic.otf",
    "LibertinusSerif-BoldItalic.otf": f"{TYPST}/LibertinusSerif-BoldItalic.otf",
    "SourceSerif4-Regular.otf": f"{SERIF}/SourceSerif4-Regular.otf",
    "SourceSerif4-Bold.otf": f"{SERIF}/SourceSerif4-Bold.otf",
    "SourceSerif4-Italic.otf": f"{SERIF}/SourceSerif4-It.otf",
    "SourceSerif4-BoldItalic.otf": f"{SERIF}/SourceSerif4-BoldIt.otf",
    "SourceSans3-Regular.otf": f"{SANS}/SourceSans3-Regular.otf",
    "SourceSans3-Bold.otf": f"{SANS}/SourceSans3-Bold.otf",
    "SourceSans3-Italic.otf": f"{SANS}/SourceSans3-It.otf",
    "SourceSans3-BoldItalic.otf": f"{SANS}/SourceSans3-BoldIt.otf",
    "DejaVuSansMono.ttf": f"{TYPST}/DejaVuSansMono.ttf",
}
# Typst cannot read variable fonts, so these are cut into fixed weights.
VARIABLE = {
    "STIXTwoText-Regular.ttf": ("STIXTwoText[wght].ttf", 400),
    "STIXTwoText-Bold.ttf": ("STIXTwoText[wght].ttf", 700),
    "STIXTwoText-Italic.ttf": ("STIXTwoText-Italic[wght].ttf", 400),
    "STIXTwoText-BoldItalic.ttf": ("STIXTwoText-Italic[wght].ttf", 700),
}


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url) as response:
        return response.read()


def save(name: str, font: TTFont) -> None:
    font.flavor = None
    font.save(OUT / name)
    font.flavor = "woff2"
    font.save(OUT / (name.rsplit(".", 1)[0] + ".woff2"))


for name, url in STATIC.items():
    save(name, TTFont(io.BytesIO(fetch(url))))
for name, (source, weight) in VARIABLE.items():
    font = TTFont(io.BytesIO(fetch(f"{STIX}/{urllib.parse.quote(source)}")))
    save(name, instantiateVariableFont(font, {"wght": weight}, updateFontNames=True))
