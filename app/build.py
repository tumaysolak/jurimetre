#!/usr/bin/env python3
"""Mac uygulamasını ortak web modüllerinden tek HTML dosyası olarak derler: app/dist/index.html"""
import pathlib
root = pathlib.Path(__file__).resolve().parent
pub = root.parent / 'public'
html = (root / 'shell.html').read_text()
css = (pub / 'style.css').read_text().replace('@import url', '@import url', 1)
parts = {
    '/*{{CSS}}*/': css,
    '/*{{QR}}*/': (pub / 'qrcode.js').read_text(),
    '/*{{COMMON}}*/': (pub / 'common.js').read_text(),
    '/*{{HOSTUI}}*/': (pub / 'host-ui.js').read_text(),
    '/*{{APP}}*/': (root / 'app.js').read_text(),
}
for k, v in parts.items():
    assert k in html, k
    html = html.replace(k, v.replace('</script', '<\\/script'))
out = root / 'dist' / 'index.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(out, len(html))
