"""Build the same-origin browser assets from a locally downloaded model and runtime."""
import argparse
import gzip
import json
import struct
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--model-directory', type=Path, required=True)
parser.add_argument('--runtime-directory', type=Path, required=True)
args = parser.parse_args()
root = Path(__file__).resolve().parent.parent
target = root / 'docs' / 'engine'
target.mkdir(exist_ok=True)

glue = args.runtime_directory / 'bergamot-translator-worker.js'
wrapper = root / 'scripts' / 'translation-worker.js'
(target / 'worker.js').write_bytes(
    b'function loadBergamot(Module) {\n' + glue.read_bytes() + b'\n}\n' + wrapper.read_bytes()
)

assets = [
    args.runtime_directory / 'bergamot-translator-worker.wasm',
    args.model_directory / 'model.enzh.intgemm.alphas.bin',
    args.model_directory / 'lex.50.50.enzh.s2t.bin',
    args.model_directory / 'srcvocab.enzh.spm',
    args.model_directory / 'trgvocab.enzh.spm',
]
raw = struct.pack('<5I', *(asset.stat().st_size for asset in assets))
data = gzip.compress(raw + b''.join(asset.read_bytes() for asset in assets), compresslevel=6, mtime=0)

names = []
chunk_size = 12 * 1024 * 1024
for offset in range(0, len(data), chunk_size):
    name = f'english-chinese-{len(names) + 1:02d}.pack'
    (target / name).write_bytes(data[offset:offset + chunk_size])
    names.append(name)
(target / 'parts.json').write_text(json.dumps({'bytes': len(data), 'files': names}) + '\n')
print(f'{len(data):,} bytes in {len(names)} parts')
