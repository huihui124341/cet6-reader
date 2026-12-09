'use strict';

const localTranslation = (() => {
  const embeddedScript = document.getElementById('offlineEngineScript');
  const observers = new Set();
  let status = '';
  let loading = null;
  let ready = false;

  function show(next) {
    status = next;
    for (const observer of observers) observer(next);
  }

  async function fetchAsset(path, signal) {
    const response = await fetch(new URL(path, location.href), {signal});
    if (!response.ok) throw new Error('翻译资源未能加载，请刷新后重试。');
    return response;
  }

  function decodeBase64(text) {
    if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(text).buffer;
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes.buffer;
  }

  async function getAssets(signal) {
    if (embeddedScript) {
      show('正在载入文件内的翻译模型…');
      await new Promise((resolve) => setTimeout(resolve, 0));
      const parts = Array.from(document.querySelectorAll('[data-model-part]'), (tag) => decodeBase64(tag.textContent));
      return {script: embeddedScript.textContent, parts};
    }
    const [manifest, script] = await Promise.all([
      fetchAsset('engine/parts.json', signal).then((response) => response.json()),
      fetchAsset('engine/worker.js', signal).then((response) => response.text()),
    ]);
    let bytes = 0;
    show('首次加载翻译模型（约 ' + Math.ceil(manifest.bytes / 1e6) + ' MB）…');
    const parts = await Promise.all(manifest.files.map(async (path) => {
      const response = await fetchAsset('engine/' + path, signal);
      const bytesHere = await response.arrayBuffer();
      bytes += bytesHere.byteLength;
      show('正在加载翻译模型 ' + Math.round(bytes / manifest.bytes * 100) + '%');
      return bytesHere;
    }));
    return {script, parts};
  }

  function connect(worker) {
    let nextId = 0;
    const requests = new Map();
    function fail(error) {
      ready = false;
      loading = null;
      worker.terminate();
      for (const pending of requests.values()) {
        clearTimeout(pending.timer);
        pending.reject(error);
      }
      requests.clear();
    }
    worker.onerror = () => fail(new Error('翻译模型未能启动，请刷新，或用新版 Chrome、Edge 打开。'));
    worker.onmessage = ({data}) => {
      const pending = requests.get(data.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      requests.delete(data.id);
      if (data.error) pending.reject(new Error(data.error));
      else pending.resolve(data.result);
    };
    const send = (kind, payload, transfers = []) => new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => fail(new Error('本地翻译处理超时，可以缩短所选文字后重试。')), 45000);
      requests.set(id, {timer, resolve, reject});
      try { worker.postMessage({id, kind, payload}, transfers); }
      catch (error) { fail(error); }
    });
    return {send, fail};
  }

  async function initialize() {
    if (typeof Worker !== 'function' || typeof WebAssembly !== 'object') {
      throw new Error('当前浏览器无法运行本地翻译，请用新版 Chrome 或 Edge 打开。');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    let assets;
    try {
      assets = await getAssets(controller.signal);
    } catch {
      throw new Error(embeddedScript
        ? '文件里的翻译模型读取失败，请重新下载。'
        : '翻译模型下载失败，请刷新重试，或使用已下载的离线版。');
    } finally {
      clearTimeout(timer);
    }
    show('正在启动本地翻译…');
    const {script, parts} = assets;
    const url = URL.createObjectURL(new Blob([script], {type: 'text/javascript'}));
    let connection;
    try {
      connection = connect(new Worker(url));
      await connection.send('initialize', parts, parts);
      ready = true;
      return connection;
    } catch (error) {
      connection?.fail(error);
      throw new Error('本地翻译未能启动。请刷新重试，或用新版 Chrome、Edge 打开。');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function translate(chunks, signal, update) {
    observers.add(update);
    try {
      if (!loading) {
        show('正在准备本地翻译…');
        loading = initialize().catch((error) => {
          loading = null;
          throw error;
        });
      } else if (!ready) {
        update(status);
      }
      const connection = await loading;
      if (signal.aborted) return [];
      update('正在翻译…');
      return await connection.send('translate', chunks);
    } finally {
      observers.delete(update);
    }
  }

  return {translate};
})();
