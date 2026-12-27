"""Build the adopted gallery and retain the original and three design studies."""
from pathlib import Path
from hashlib import sha256
import re

ROOT = Path(__file__).resolve().parents[1]
BASE = (ROOT / 'design-src/base.html').read_text()
APP_SCRIPT = 'app.js?v=' + sha256((ROOT / 'docs/app.js').read_bytes()).hexdigest()[:12]
BASE = BASE.replace('src="./app.js"', f'src="./{APP_SCRIPT}"')
DIRECTIONS = {
    'a': ('GALLERY', '音と形のギャラリー', '#f4f4f0'),
    'b': ('INSTRUMENT', '黒い音響装置', '#0b0b0b'),
    'c': ('EDITORIAL', '実験雑誌', '#ffffff'),
}
GALLERY_DESCRIPTION = (
    'FORM / TONE は、音・形・数のつながりに触れる小さな実験室。'
    '三角形を鳴らし、12を分け、432 Hzと440 Hzを聴き比べながら、不思議を確かめます。'
)
HERO_PATTERN = re.compile(r'    <section class="hero wrap" id="top".*?    </section>', re.S)
assert len(HERO_PATTERN.findall(BASE)) == 1, 'Keep the original page in design-src/base.html.'


def build_direction(letter, *, adopted=False):
    name, description, color = DIRECTIONS[letter]
    hero = (ROOT / f'design-src/{letter}-hero.html').read_text().rstrip()
    html = HERO_PATTERN.sub(lambda _: hero, BASE, count=1)
    stage = ' data-site="main"' if adopted else ''
    asset_root = './' if adopted else '../'
    design_root = './designs/' if adopted else './'
    html = html.replace('<html lang="ja">', f'<html lang="ja" data-design="{letter}"{stage}>', 1)
    title = f'{letter.upper()} — {name}｜おと、かたち、すうじ。'
    if letter == 'a':
        title = 'FORM / TONE｜音と形の小さな実験室' if adopted else 'A — GALLERY｜FORM / TONE'
        html = re.sub(
            r'<meta name="description" content="[^"]+">',
            f'<meta name="description" content="{GALLERY_DESCRIPTION}">',
            html, count=1,
        )
        # User-selected proposal 09. CSS hides transparent outer margins only.
        wordmark = (f'<a class="brand form-tone-brand" href="#top" aria-label="FORM / TONE トップへ">'
                    f'<span class="brand-lockup" aria-hidden="true">'
                    f'<img src="{asset_root}assets/formtone-09.png" width="2172" height="724" alt=""></span></a>')
        html, brand_count = re.subn(r'<a class="brand" href="#top"[^>]*>.*?</a>', wordmark, html, flags=re.S)
        assert brand_count == 2
        mina = '<a class="mina-link" href="https://djnaoyaman.github.io/" aria-label="MINAのサイトへ">MINA <span aria-hidden="true">↗</span></a>'
        html = html.replace('<div class="header-actions">', '<div class="header-actions">' + mina, 1)
        html = html.replace('<a href="#notes">動画と出典</a></nav>', '<a href="#notes">動画と出典</a>' + mina + '</nav>', 1)
        manifesto = (ROOT / 'design-src/a-manifesto.html').read_text().rstrip()
        html = re.sub(r'    <div class="intro-strip">.*?</div></div>', lambda _: manifesto, html, count=1)
        controls = re.search(r'          <div class="lab-controls">.*?</div></div>\n', html)
        assert controls, 'Keep shape controls together.'
        html = html[:controls.start()] + html[controls.end():]
        shape_name = '<div class="shape-name" id="shape-name">三角形</div>'
        html = html.replace(shape_name, shape_name + controls.group(0).strip(), 1)
        for class_name in ['section-heading', 'divide-experiment experiment', 'shape-lab experiment', 'harmonic-keys', 'tuning-pair', 'unit-experiment experiment', 'connection-layout', 'source-film']:
            html = html.replace(f'class="{class_name}"', f'class="{class_name}" data-reveal')
        footer = (
            '<footer class="site-footer wrap"><div class="footer-brand">' + wordmark
            + '<p lang="en">AN EXPERIMENT IN SOUND, FORM &amp; NUMBER.</p></div>'
            + '<div class="footer-links"><p lang="en">EXPLORE</p><a href="#shape">かたちを鳴らす</a><a href="#notes">動画と参考資料</a>'
            + f'<a href="{asset_root}logos/">ロゴのスタディ</a></div>'
            + '<div class="footer-links"><p lang="en">ELSEWHERE</p><a href="https://djnaoyaman.github.io/">MINA ↗</a>'
            + '</div>'
            + '<div class="footer-wordmark" aria-hidden="true">Form. Tone.</div>'
            + '<div class="footer-bottom"><span>FORM / TONE · 2026</span><span>音を鳴らすには、図形や再生ボタンに触れてください。</span></div></footer>'
        )
        html = re.sub(r'<footer class="site-footer wrap">.*?</footer>', lambda _: footer, html, count=1)
    html = re.sub(r'<title>.*?</title>', f'<title>{title}</title>', html, count=1)
    html = re.sub(r'<meta name="theme-color" content="[^"]+">', f'<meta name="theme-color" content="{color}">', html, count=1)

    html = html.replace('href="./favicon.svg"', f'href="{design_root}mono-favicon.svg"')
    styles = (
        f'<link rel="stylesheet" href="{asset_root}style.css">\n'
        f'  <link rel="stylesheet" href="{design_root}common.css">\n'
        f'  <link rel="stylesheet" href="{design_root}{letter}.css">'
    )
    if letter == 'a':
        styles += f'\n  <link rel="stylesheet" href="{design_root}a-exhibits.css">'
        styles += f'\n  <link rel="stylesheet" href="{asset_root}brand.css">'
        styles += f'\n  <script type="module" src="{asset_root}terrain.js"></script>'
    if not adopted:
        styles += '\n  <script>if(new URLSearchParams(location.search).get("preview")==="1")document.documentElement.classList.add("design-embed");</script>'
    html = html.replace('<link rel="stylesheet" href="./style.css">', styles, 1)
    html = html.replace(f'src="./{APP_SCRIPT}"', f'src="{asset_root}{APP_SCRIPT}"')

    if not adopted:
        html = html.replace('href="./designs/"', 'href="./"')
        links = ''.join(
            f'<a href="./{key}.html"' + (' aria-current="page"' if key == letter else '')
            + f'><b>{key.upper()}</b><span class="direction-name">{item[0]}</span></a>'
            for key, item in DIRECTIONS.items()
        )
        bar = (
            '<nav class="direction-bar" aria-label="デザイン案の切り替え">'
            '<a class="direction-back" href="./">3案を見比べる</a>'
            f'<div class="direction-links">{links}</div>'
            '<span class="direction-mark">MONOCHROME STUDIES</span></nav>'
        )
        html = html.replace('<body>', '<body>\n  ' + bar, 1)
        bottom = (
            f'<div class="direction-bottom wrap"><strong>{letter.upper()} — {name} / {description}</strong>'
            '<a href="../">採用デザインを見る</a>'
            '<a href="./">3つのデザインを見比べる</a>'
            '<a href="../original.html">元のデザインを見る</a></div>'
        )
        html = html.replace('  <footer class="site-footer', '  ' + bottom + '\n  <footer class="site-footer', 1)
    return html


# Both are build outputs. Regeneration always starts from the preserved original.
(ROOT / 'docs/original.html').write_text(BASE)
for letter, (name, _, _) in DIRECTIONS.items():
    (ROOT / f'docs/designs/{letter}.html').write_text(build_direction(letter))
    print(f'Built {letter.upper()} / {name}')
(ROOT / 'docs/index.html').write_text(build_direction('a', adopted=True))
print('Built adopted FORM / TONE gallery at /; preserved original at /original.html')

# The comparison page is an authored static page; maintain its navigation on rebuild.
comparison_path = ROOT / 'docs/designs/index.html'
comparison = comparison_path.read_text()
comparison = comparison.replace('<a href="../">現在のデザイン</a>', '<a href="../">採用デザイン</a>')
comparison = comparison.replace('<a href="../">元のデザインを見る</a>', '<a href="../original.html">元のデザインを見る</a>')
comparison_path.write_text(comparison)


# GitHub Pages metadata. The repository publishes main /docs.
from urllib.parse import quote
from xml.etree import ElementTree as ET

PAGES_URL = 'https://djnaoyaman.github.io/form_tone/'
PAGES_ROOT = ROOT / 'docs'
ET.register_namespace('', 'http://www.sitemaps.org/schemas/sitemap/0.9')
urlset = ET.Element('{http://www.sitemaps.org/schemas/sitemap/0.9}urlset')
canonical_pattern = re.compile(r"<link\b[^>]*\brel\s*=\s*(?:\"canonical\"|'canonical')[^>]*>", re.I)
pages = sorted(PAGES_ROOT.rglob('*.html'), key=lambda page: (page != PAGES_ROOT / 'index.html', page.as_posix()))
for page in pages:
    relative = page.relative_to(PAGES_ROOT).as_posix()
    if relative == 'index.html':
        relative = ''
    elif relative.endswith('/index.html'):
        relative = relative[:-len('index.html')]
    canonical = PAGES_URL + quote(relative, safe='/')
    # Preserve the two hand-authored pages on rebuild, including their consent controls.
    asset_root = '../' * (len(page.relative_to(PAGES_ROOT).parts) - 1) or './'
    content = canonical_pattern.sub('', page.read_text(encoding='utf-8'))
    content = re.sub(r'\s*<link rel="stylesheet" href="(?:\.\.?/)+mina-measure\.css">', '', content)
    content = re.sub(r'\s*<script defer src="(?:\.\.?/)+mina-measure\.js"></script>', '', content)
    metadata = (
        f'\n  <link rel="canonical" href="{canonical}">\n'
        f'  <link rel="stylesheet" href="{asset_root}mina-measure.css">\n'
        f'  <script defer src="{asset_root}mina-measure.js"></script>\n</head>'
    )
    content = re.sub(r'\s*</head>', lambda _: metadata, content, count=1)
    if 'data-mina-consent' not in content:
        content = content.replace('</body>', '  <div data-mina-consent></div>\n</body>', 1)
    page.write_text(content, encoding='utf-8')
    entry = ET.SubElement(urlset, '{http://www.sitemaps.org/schemas/sitemap/0.9}url')
    ET.SubElement(entry, '{http://www.sitemaps.org/schemas/sitemap/0.9}loc').text = canonical
(PAGES_ROOT / '.nojekyll').write_text('', encoding='utf-8')
(PAGES_ROOT / 'robots.txt').write_text(f'User-agent: *\nAllow: /\n\nSitemap: {PAGES_URL}sitemap.xml\n', encoding='utf-8')
ET.indent(urlset, space='  ')
ET.ElementTree(urlset).write(PAGES_ROOT / 'sitemap.xml', encoding='utf-8', xml_declaration=True)
print(f'Updated canonical URLs and sitemap for {len(pages)} pages.')
