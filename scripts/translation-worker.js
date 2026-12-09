/* Bergamot WASM integration, adapted from runonweb's translate worker (MIT)
   and bergamot-translator (MPL-2.0). See the distributed notices. */
'use strict';

const gemmExports = {
  int8_prepare_a: 'int8PrepareAFallback',
  int8_prepare_b: 'int8PrepareBFallback',
  int8_prepare_b_from_transposed: 'int8PrepareBFromTransposedFallback',
  int8_prepare_b_from_quantized_transposed: 'int8PrepareBFromQuantizedTransposedFallback',
  int8_prepare_bias: 'int8PrepareBiasFallback',
  int8_multiply_and_add_bias: 'int8MultiplyAndAddBiasFallback',
  int8_select_columns_of_b: 'int8SelectColumnsOfBFallback',
};
let engine;
let service;
let model;

async function initialize(parts) {
  if (typeof DecompressionStream !== 'function') throw new Error('当前浏览器没有解压功能，请用新版 Chrome 或 Edge 打开。');
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'));
  const bundle = await new Response(stream).arrayBuffer();
  const directory = new DataView(bundle);
  let offset = 5 * Uint32Array.BYTES_PER_ELEMENT;
  const files = Array.from({length: 5}, (_, index) => {
    const size = directory.getUint32(index * Uint32Array.BYTES_PER_ELEMENT, true);
    const file = new Uint8Array(bundle, offset, size);
    offset += size;
    return file;
  });
  if (offset !== bundle.byteLength) throw new Error('翻译模型不完整，请重新下载。');
  const [wasm, weights, shortlist, sourceVocab, targetVocab] = files;
  engine = await startEngine(wasm);
  service = new engine.BlockingService({cacheSize: 0});
  const vocabs = new engine.AlignedMemoryList();
  vocabs.push_back(aligned(sourceVocab, 64));
  vocabs.push_back(aligned(targetVocab, 64));
  const config = [
    'beam-size: 3', 'normalize: 1.0', 'word-penalty: 0', 'cpu-threads: 0',
    'gemm-precision: int8shiftAlphaAll', 'skip-cost: true', 'alignment: soft',
    'quiet: true', 'quiet-translation: true', 'max-length-break: 128',
    'mini-batch-words: 512', 'workspace: 128', 'max-length-factor: 2.0',
  ].join('\n') + '\n';
  model = new engine.TranslationModel(config, aligned(weights, 256), aligned(shortlist, 64), vocabs, null);
}

function startEngine(wasm) {
  return new Promise((resolve, reject) => {
    const runtime = {
      instantiateWasm(imports, accept) {
        imports.wasm_gemm = Object.fromEntries(Object.entries(gemmExports).map(([name, target]) => [
          name, (...args) => runtime.asm[target](...args),
        ]));
        WebAssembly.instantiate(wasm, imports).then(({instance}) => accept(instance), reject);
        return {};
      },
      onRuntimeInitialized() { resolve(runtime); },
      onAbort(reason) { reject(new Error(String(reason))); },
    };
    loadBergamot(runtime);
  });
}

function aligned(bytes, alignment) {
  const memory = new engine.AlignedMemory(bytes.length, alignment);
  memory.getByteArrayView().set(bytes);
  return memory;
}

function translate(chunks) {
  const input = new engine.VectorString();
  const options = new engine.VectorResponseOptions();
  let responses;
  try {
    for (const chunk of chunks) {
      input.push_back(chunk);
      options.push_back({alignment: false, html: false, qualityScores: false});
    }
    responses = service.translate(model, input, options);
    return chunks.map((_, index) => responses.get(index).getTranslatedText());
  } finally {
    responses?.delete();
    options.delete();
    input.delete();
  }
}

self.onmessage = async ({data}) => {
  try {
    if (data.kind === 'initialize') await initialize(data.payload);
    const result = data.kind === 'translate' ? translate(data.payload) : null;
    self.postMessage({id: data.id, result});
  } catch (error) {
    self.postMessage({id: data.id, error: error.message || String(error)});
  }
};
