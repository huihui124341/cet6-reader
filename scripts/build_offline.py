"""Package the reader, dictionary, and translation model into one offline web page."""
import argparse
import base64
import json
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
args = parser.parse_args()
dist = Path(__file__).resolve().parent.parent / 'docs'

def script(code, attributes=''):
    if '</script' in code.lower():
        raise ValueError('Script content needs escaping before embedding')
    return '<script' + attributes + '>\n' + code + '\n</script>\n'

template = (dist / 'index.html').read_text()
csp = (
    "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; "
    "style-src 'unsafe-inline'; worker-src blob:; connect-src 'none'; "
    "object-src 'none'; base-uri 'none'; form-action 'none'"
)
template = template.replace('<head>', '<head>\n  <meta http-equiv="Content-Security-Policy" content="' + csp + '">')
template = template.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + (dist / 'style.css').read_text() + '</style>')
template = template.replace('  <script src="local-translation.js" defer></script>\n', '')
template = template.replace('  <script src="app.js" defer></script>\n', '')
template = template.replace('<title>六级点读</title>', '<title>六级点读 · 离线版</title>')
template = template.replace('<body>', '<body>\n<noscript>请把这个文件下载到设备，再用支持 JavaScript 的浏览器打开。</noscript>')
before_body_close, after_body_close = template.rsplit('</body>', 1)

with args.output.open('w', encoding='utf-8') as target:
    target.write(before_body_close)
    dictionary = (dist / 'dictionary.json').read_text().replace('<', '\\u003c')
    target.write(script(dictionary, ' type="application/json" id="offlineDictionary"'))
    worker = (dist / 'engine' / 'worker.js').read_text()
    target.write(script(worker, ' type="text/plain" id="offlineEngineScript"'))
    manifest = json.loads((dist / 'engine' / 'parts.json').read_text())
    for name in manifest['files']:
        compressed = (dist / 'engine' / name).read_bytes()
        target.write(script(base64.b64encode(compressed).decode('ascii'), ' type="application/octet-stream" data-model-part'))
    notices = '\n\n'.join(p.read_text() for p in sorted((dist / 'licenses').glob('*.txt')))
    target.write(script(notices, ' type="text/plain" id="licenseNotices"'))
    for name in ('local-translation.js', 'app.js'):
        target.write(script((dist / name).read_text()))
    target.write('</body>' + after_body_close)
print(f'{args.output} ({args.output.stat().st_size:,} bytes)')
