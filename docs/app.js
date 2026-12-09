"use strict";

const $ = (id) => document.getElementById(id);
const icon = (name) => '<svg class="icon" aria-hidden="true"><use href="#' + name + '"/></svg>';
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const getLocal = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem('cet6.' + key)) ?? fallback; }
  catch { return fallback; }
};
const saveLocal = (key, value) => {
  try { localStorage.setItem('cet6.' + key, JSON.stringify(value)); return true; }
  catch { return false; }
};

const sample = [
  ['Attention is often treated as a resource that simply runs out, like the battery in a phone.', '人们常把注意力看作一种终会耗尽的资源，就像手机电池一样。'],
  ['Yet our ability to concentrate depends partly on the deliberate choices we make about what to notice and what to ignore.', '然而，我们能否集中注意力，部分取决于我们有意识地选择关注什么、忽略什么。'],
  ['When every notification seems urgent, even a simple task can feel surprisingly demanding.', '当每条通知都仿佛十万火急时，就连一件简单的任务都可能让人觉得格外费劲。'],
  ['Researchers suggest that interruptions come with a hidden cost.', '研究人员指出，注意力被打断会带来一种不易察觉的代价。'],
  ['After checking a message, we may return to our work within seconds, but recovering the mental context of the task often takes much longer.', '看完一条消息后，我们也许几秒钟就能重新开始工作，但找回刚才的思路，往往要花更长时间。'],
  ['This is especially true when the work requires us to compare several ideas or follow a complex argument.', '当任务要求我们比较几个观点，或跟上一段复杂的论证时，尤其如此。'],
  ['Fortunately, protecting our attention does not require us to reject technology altogether.', '好在，保护注意力无须彻底拒绝科技。'],
  ['We can put our phones out of reach, decide in advance when to check messages, and leave a short note about where we stopped.', '我们可以把手机放到够不着的地方，提前定好看消息的时间，或者简单记下自己做到哪一步。'],
  ['What matters is that the environment supports the kind of thinking we intend to do.', '重要的是，让周围的环境有利于我们进行所需的思考。']
];
const demo = {
  title: 'The Art of Paying Attention',
  text: [0, 3, 6].map((start) => sample.slice(start, start + 3).map(([en]) => en).join(' ')).join('\n\n'),
  source: 'demo',
};
const sampleDefinitions = {
  deliberate: ['dɪˈlɪbərət', ['adj. 有意的；深思熟虑的', 'v. 仔细考虑；审议'], '', [], 'deliberate choices 指「有意识作出的选择」。'],
  context: ['ˈkɒntekst', ['n. 背景；语境；上下文'], '', [], 'mental context 在这篇文章里指被打断前正在想什么、做到哪里，也就是「刚才的思路」。'],
  resource: ['rɪˈsɔːs', ['n. 资源；可利用的手段'], '', [], 'a resource that runs out 指「会耗尽的资源」。'],
  demanding: ['dɪˈmɑːndɪŋ', ['adj. 要求高的；费力的'], '', [], 'a demanding task 指「一件费力的任务」。'],
  interruptions: ['ˌɪntəˈrʌpʃənz', ['n. 打断；中断（复数）'], 'interruption', [], '这篇文章指被消息等打断注意力。'],
  argument: ['ˈɑːɡjəmənt', ['n. 论证；论点；争论'], '', [], 'follow a complex argument 指「跟上一段复杂的论证」。'],
};
const embeddedDictionary = $('offlineDictionary');
const dictionary = embeddedDictionary
  ? Promise.resolve(JSON.parse(embeddedDictionary.textContent))
  : fetch(new URL('dictionary.json', location.href))
    .then((response) => {
      if (!response.ok) throw new Error('词典加载失败');
      return response.json();
    })
    .catch(() => ({}));
embeddedDictionary?.remove();
const wordPattern = /[A-Za-zÀ-ÖØ-öø-ÿ]+(?:[’'\-‐][A-Za-zÀ-ÖØ-öø-ÿ]+)*/g;
const sentenceSegmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('en', {granularity: 'sentence'}) : null;
const translationCache = new Map(getLocal('translations', []));
const saved = getLocal('saved', []);
let custom = getLocal('material', null);
let material = demo;
let mode = 'word';
let tokens = [];
let tokensByID = new Map();
let currentText = '';
let currentSentences = [];
let active = null;
let request = null;
let selection = [];
let drag = null;
let toastTimer = 0;
let editingMaterial = null;
const lastMaterial = getLocal('current', 'demo');

const cleanText = (value) => value.trim().replace(/\s+/g, ' ');
const plainKey = (value) => value.toLowerCase().replace(/’/g, "'").replace(/‐/g, '-');
const isWord = (value) => /^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:[’'\-‐][A-Za-zÀ-ÖØ-öø-ÿ]+)*$/.test(value);
const entryKey = (item) => item.kind + '|' + plainKey(cleanText(item.query));
const translationKey = (value) => plainKey(cleanText(value));
const sampleTranslations = new Map(sample.map(([en, zh]) => [translationKey(en), zh]));
const detail = $('detail');
const surface = $('surface');

function notify(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3300);
}

function setView(view) {
  const reading = view === 'reading';
  $('readingView').hidden = !reading;
  $('savedView').hidden = reading;
  for (const [id, selected] of [['readingNav', reading], ['savedNav', !reading]]) {
    $(id).classList.toggle('active', selected);
    if (selected) $(id).setAttribute('aria-current', 'page');
    else $(id).removeAttribute('aria-current');
  }
  if (!reading) {
    detail.classList.remove('is-open');
    renderSaved();
  }
}

function updateMaterials() {
  $('customNav').hidden = !custom;
  if (custom) {
    $('customLabel').textContent = custom.title;
    $('customNav').title = custom.title;
  }
  $('demoNav').classList.toggle('active', material === demo);
  $('customNav').classList.toggle('active', material === custom);
}

function openMaterial(next) {
  material = next;
  saveLocal('current', next === demo ? 'demo' : 'custom');
  setView('reading');
  updateMaterials();
  renderMaterial();
  clearResult();
  if (next === demo) showSampleResult();
}

function sentencesFor(source) {
  if (sentenceSegmenter) {
    const flowing = source.replace(/(?<!\n)\n(?!\n)/g, ' ');
    return [...sentenceSegmenter.segment(flowing)].map(({index, segment}) => [index, index + segment.length]);
  }
  return Array.from(source.matchAll(/[^.!?\n]+(?:[.!?]+|$)|[^\n]+/g), (match) => [match.index, match.index + match[0].length]);
}

function addToken(node, start, end, text) {
  const index = tokens.length;
  node.dataset.token = index;
  node.setAttribute('role', 'button');
  node.setAttribute('aria-label', text);
  node.tabIndex = index ? -1 : 0;
  tokens.push({index, start, end, text, node});
  tokensByID.set(String(index), tokens[index]);
}

function renderText() {
  currentText = material.text.replace(/\r\n?/g, '\n');
  let position = 0;
  const fragments = currentText.split(/(\n{2,})/);
  const fragment = document.createDocumentFragment();
  for (const paragraph of fragments) {
    if (paragraph.trim()) {
      const p = element('p');
      let end = 0;
      for (const match of paragraph.matchAll(wordPattern)) {
        p.append(paragraph.slice(end, match.index));
        const word = match[0];
        const token = element('span', 'token', word);
        end = match.index + word.length;
        addToken(token, position + match.index, position + end, word);
        p.append(token);
      }
      p.append(paragraph.slice(end));
      fragment.append(p);
    }
    position += paragraph.length;
  }
  surface.replaceChildren(fragment);
}

function renderMaterial() {
  tokens = [];
  tokensByID = new Map();
  selection = [];
  const isDemo = material === demo;
  $('docLabel').textContent = isDemo ? '六级阅读 · 示例文章' : '英文原文 · 我的材料';
  $('docTitle').textContent = material.title;
  $('docTitle').lang = isDemo ? 'en' : 'zh-CN';
  $('editOpen').hidden = isDemo;
  renderText();
  currentSentences = sentencesFor(currentText);
  $('wordCount').textContent = tokens.length.toLocaleString('zh-CN') + ' 词';
  updateModeHint();
}

function setMode(next) {
  mode = next;
  $('wordMode').setAttribute('aria-pressed', String(mode === 'word'));
  $('lineMode').setAttribute('aria-pressed', String(mode === 'line'));
  updateModeHint();
}

function updateModeHint() {
  $('modeHint').textContent = mode === 'word' ? '点一个词查释义' : '划过几个词，或点一下译整句';
}

function highlight(first, last = first) {
  for (const node of selection) node.classList.remove('selected');
  selection = [];
  if (!first || !last) return;
  const begin = Math.min(first.index, last.index);
  const end = Math.max(first.index, last.index);
  selection = tokens.slice(begin, end + 1).map((token) => token.node);
  for (const node of selection) node.classList.add('selected');
}

function clearResult() {
  request?.abort();
  active = null;
  detail.classList.remove('is-open');
  highlight(null);
  renderResult();
}

function showSampleResult() {
  const token = tokens.find((word) => word.text === 'deliberate');
  if (!token) return;
  highlight(token);
  active = {kind: 'word', query: token.text, value: fromDictionary('deliberate', sampleDefinitions.deliberate)};
  renderResult();
}

function tokenAt(x, y, nearest) {
  const hit = document.elementFromPoint(x, y);
  const node = hit?.closest('[data-token]');
  if (node && surface.contains(node)) return tokensByID.get(node.dataset.token);
  if (!nearest || !hit || !surface.contains(hit)) return null;
  let best = null;
  let distance = Infinity;
  for (const token of tokens) {
    const rect = token.node.getBoundingClientRect();
    if (y < rect.top - 6 || y > rect.bottom + 6) continue;
    const score = Math.max(rect.left - x, 0, x - rect.right) + 4 * Math.abs(y - (rect.top + rect.bottom) / 2);
    if (score < distance) {
      distance = score;
      best = token;
    }
  }
  return best;
}

function queryRange(first, last) {
  const begins = first.index <= last.index ? first : last;
  const ends = begins === first ? last : first;
  const punctuation = currentText.slice(ends.end).match(/^[.,!?:;”"’)]*/)[0];
  return cleanText(currentText.slice(begins.start, ends.end + punctuation.length));
}

function pickWord(token) {
  highlight(token);
  lookUp(token.text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''), 'word');
}

function pickSentence(token) {
  const range = currentSentences.find(([start, end]) => token.start >= start && token.start < end);
  if (!range) { pickWord(token); return; }
  const sentenceTokens = tokens.filter((word) => word.start >= range[0] && word.start < range[1]);
  highlight(sentenceTokens[0], sentenceTokens.at(-1));
  lookUp(cleanText(currentText.slice(...range)), 'line');
}

function pickAt(token) {
  if (mode === 'line') pickSentence(token);
  else pickWord(token);
}

surface.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  const token = tokenAt(event.clientX, event.clientY, false);
  if (!token) return;
  drag = {pointer: event.pointerId, x: event.clientX, y: event.clientY, first: token, last: token, moved: false, previous: selection};
  surface.setPointerCapture(event.pointerId);
});

surface.addEventListener('pointermove', (event) => {
  if (!drag || drag.pointer !== event.pointerId) return;
  const distance = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
  if (!drag.moved && distance < 6) return;
  drag.moved = true;
  const token = tokenAt(event.clientX, event.clientY, true);
  if (token && token !== drag.last) {
    drag.last = token;
    highlight(drag.first, drag.last);
  }
});

surface.addEventListener('pointerup', (event) => {
  if (!drag || drag.pointer !== event.pointerId) return;
  const {first, last, moved} = drag;
  drag = null;
  if (first !== last) lookUp(queryRange(first, last), 'line');
  else if (!moved) pickAt(first);
});

surface.addEventListener('pointercancel', () => {
  if (!drag) return;
  for (const node of selection) node.classList.remove('selected');
  selection = drag.previous;
  for (const node of selection) node.classList.add('selected');
  drag = null;
});
surface.addEventListener('contextmenu', (event) => { if (event.target.closest('.token')) event.preventDefault(); });
surface.addEventListener('keydown', (event) => {
  const token = tokensByID.get(event.target.dataset.token);
  if (!token) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    pickAt(token);
    return;
  }
  const step = {ArrowLeft: -1, ArrowRight: 1}[event.key];
  const next = tokens[token.index + step];
  if (!next) return;
  event.preventDefault();
  token.node.tabIndex = -1;
  next.node.tabIndex = 0;
  next.node.focus();
});

function fromDictionary(root, record) {
  const [phonetic, definitions, base, , context] = record;
  return {phonetic, definitions, base, context, source: context ? '六级示例词条' : 'ECDICT', root};
}

function matchDictionary(term, entries) {
  const key = plainKey(term);
  if (material === demo && Object.hasOwn(sampleDefinitions, key)) return fromDictionary(key, sampleDefinitions[key]);
  const candidates = [key, key.replace(/'s$/, ''), key.replace(/n't$/, ''), key.replace(/-/g, ' ')];
  for (const root of candidates) {
    if (Object.hasOwn(entries, root)) return fromDictionary(root, entries[root]);
  }
  const forms = [
    key.replace(/ies$/, 'y'), key.replace(/ves$/, 'f'), key.replace(/es$/, ''), key.replace(/s$/, ''),
    key.replace(/(ed|ing)$/, 'e'), key.replace(/(ed|ing)$/, ''), key.replace(/([a-z])\1(ed|ing)$/, '$1')
  ];
  for (const root of new Set(forms)) {
    if (root === key || !Object.hasOwn(entries, root)) continue;
    if (!entries[root][3].includes(key)) continue;
    return {...fromDictionary(root, entries[root]), base: root};
  }
  return null;
}

function translateChunks(source) {
  if (source.length > 2500) throw new Error('这段有点长，请分成几句话翻译。');
  const chunks = [];
  const encode = new TextEncoder();
  let current = '';
  for (const segment of sentencesFor(source).map((range) => source.slice(...range))) {
    if (encode.encode(current + segment).length <= 480) {
      current += segment;
      continue;
    }
    if (current.trim()) chunks.push(current.trim());
    current = '';
    for (const word of segment.match(/\S+\s*/g) ?? []) {
      if (encode.encode(word).length > 480) throw new Error('所选文字中有一段过长，请缩短选区。');
      if (encode.encode(current + word).length > 480) {
        chunks.push(current.trim());
        current = '';
      }
      current += word;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function fromMemory(source) {
  const known = sampleTranslations.get(translationKey(source));
  if (known) return {translation: known, source: '示例译文'};
  const ranges = sentencesFor(source);
  const matches = ranges.map((range) => sampleTranslations.get(translationKey(source.slice(...range))));
  if (ranges.length && matches.every(Boolean)) return {translation: matches.join(''), source: '示例译文'};
  return translationCache.get(translationKey(source));
}

async function translateSelection(source, signal, showStatus) {
  const chunks = translateChunks(source);
  if (!chunks.length) throw new Error('请选择要翻译的英文。');
  const translations = await localTranslation.translate(chunks, signal, showStatus);
  if (signal.aborted) return;
  const translation = translations.map((line) => line.trim()).join('');
  if (!/[\p{Script=Han}]/u.test(translation)) throw new Error('暂时没有译出中文，可以连同前后的词一起划选。');
  const result = {translation, source: '本地机器翻译'};
  const key = translationKey(source);
  translationCache.delete(key);
  translationCache.set(key, result);
  if (translationCache.size > 80) translationCache.delete(translationCache.keys().next().value);
  saveLocal('translations', [...translationCache]);
  return result;
}

async function lookUp(query, kind) {
  if (!query) return;
  request?.abort();
  const pending = new AbortController();
  request = pending;
  active = {query, kind};
  const result = active;
  detail.classList.add('is-open');
  detail.scrollTop = 0;
  renderResult();
  try {
    if (kind === 'word' && isWord(query)) result.value = matchDictionary(query, await dictionary);
    if (pending.signal.aborted) return;
    const showStatus = (status) => {
      if (!pending.signal.aborted && active === result) {
        result.status = status;
        const label = $('detailBody').querySelector('.status-text');
        if (label) label.textContent = status;
      }
    };
    if (!result.value) result.value = fromMemory(query) ?? await translateSelection(query, pending.signal, showStatus);
  } catch (error) {
    if (pending.signal.aborted) return;
    result.error = error.message || '本地翻译未能完成，请重试。';
  }
  if (active === result) renderResult();
}

function speak(text) {
  if (!('speechSynthesis' in window)) {
    notify('当前浏览器无法朗读英文。');
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-GB';
  utterance.rate = .9;
  utterance.onerror = (event) => {
    if (!['canceled', 'interrupted'].includes(event.error)) notify('当前设备未能播放英文语音。');
  };
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

function renderResult() {
  const target = $('detailBody');
  target.replaceChildren();
  if (!active) {
    target.append(element('p', 'detail-empty', '点一个单词，或划过一段英文。'));
    return;
  }
  const item = active;
  const word = item.kind === 'word';
  const heading = element('h3', 'result-title' + (word ? '' : ' sentence'), item.query);
  heading.lang = 'en';
  target.append(element('p', 'result-type', word ? '单词释义' : '句子翻译'), heading);
  const sound = element('div', 'sound-line');
  const audio = element('button', 'icon-button');
  audio.type = 'button';
  audio.setAttribute('aria-label', '朗读英文');
  audio.title = '朗读英文';
  audio.innerHTML = icon('sound');
  audio.addEventListener('click', () => speak(item.query));
  sound.append(audio);
  if (item.value?.phonetic) sound.append(element('span', '', '/' + item.value.phonetic + '/'));
  target.append(sound);
  const definitions = element('div', 'definitions');
  if (item.error) definitions.append(element('p', 'status-text', item.error));
  else if (!item.value) definitions.append(element('p', 'status-text', item.status ?? (word ? '正在查词…' : '正在翻译…')));
  else {
    const {definitions: lines, translation, context, base, source} = item.value;
    for (const line of lines ?? [translation]) {
      const p = element('p', 'definition-line');
      const pos = line.match(/^([a-z]{1,5}\.)\s+(.+)$/i);
      if (pos) p.append(element('span', '', pos[1]), document.createTextNode(pos[2]));
      else p.textContent = line;
      definitions.append(p);
    }
    if (base && plainKey(item.query) !== base) definitions.append(element('p', 'term-root', '词形对应 ' + base));
    if (context) {
      const note = element('div', 'context-note');
      note.append(element('strong', '', '在这篇文章里'), element('p', '', context));
      definitions.append(note);
    }
    definitions.append(element('p', 'source-label', source));
  }
  target.append(definitions);
  if (!item.value && !item.error) return;
  const actions = element('div', 'result-actions');
  if (item.value) {
    const marked = saved.some((record) => entryKey(record) === entryKey(item));
    const bookmark = element('button', 'button secondary' + (marked ? ' is-saved' : ''));
    bookmark.type = 'button';
    bookmark.setAttribute('aria-pressed', String(marked));
    bookmark.innerHTML = icon(marked ? 'check' : 'saved') + (marked ? '已收藏' : '加入生词本');
    bookmark.addEventListener('click', () => toggleSaved(item));
    actions.append(bookmark);
  }
  if (item.error) {
    const retry = element('button', 'button secondary', '重试');
    retry.type = 'button';
    retry.addEventListener('click', () => lookUp(item.query, item.kind));
    actions.append(retry);
  }
  target.append(actions);
}

function refreshSaved() {
  $('savedCount').textContent = saved.length;
  $('exportSaved').disabled = !saved.length;
}

function toggleSaved(item) {
  const index = saved.findIndex((record) => entryKey(record) === entryKey(item));
  if (index >= 0) saved.splice(index, 1);
  else saved.unshift({kind: item.kind, query: item.query, value: item.value, title: material.title});
  const persisted = saveLocal('saved', saved);
  refreshSaved();
  if (!$('savedView').hidden) renderSaved();
  else renderResult();
  notify(persisted ? (index >= 0 ? '已取消收藏' : '已加入生词本') : '浏览器存储不可用，本次打开期间仍可查看。');
}

function renderSaved() {
  refreshSaved();
  const target = $('savedList');
  target.replaceChildren();
  $('savedDescription').textContent = saved.length ? '共收藏 ' + saved.length + ' 条，可在这里复习或导出。' : '复习阅读时收藏的单词和句子。';
  if (!saved.length) {
    target.append(element('p', 'empty-list', '你的生词本还是空的。查词或翻译后，点「加入生词本」就能在这里复习。'));
    return;
  }
  for (const record of saved) {
    const row = element('article', 'saved-row');
    const content = element('div');
    const heading = element('h2', '', record.query);
    heading.lang = 'en';
    content.append(heading, element('p', '', record.value.definitions?.join('；') ?? record.value.translation), element('p', 'source-label', record.title));
    const button = element('button', 'button secondary', '移除');
    button.type = 'button';
    button.setAttribute('aria-label', '移除 ' + record.query);
    button.addEventListener('click', () => toggleSaved(record));
    row.append(content, button);
    target.append(row);
  }
}

function exportSaved() {
  if (!saved.length) return;
  const quote = (value) => '"' + String(value ?? '').replace(/^[=+\-@]/, "'$&").replaceAll('"', '""') + '"';
  const rows = [['类型', '英文', '音标', '中文', '来源材料']];
  for (const {kind, query, value, title} of saved) rows.push([kind === 'word' ? '单词' : '句子', query, value.phonetic, value.definitions?.join('；') ?? value.translation, title]);
  const data = '\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([data], {type:'text/csv;charset=utf-8'}));
  const link = element('a');
  link.href = url;
  link.download = '六级点读生词本.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setCustom(next) {
  custom = next;
  if (!saveLocal('material', next)) notify('浏览器存储不可用，本次打开期间仍可点读。');
}

function openPaste(shouldEdit) {
  editingMaterial = shouldEdit ? material : null;
  const dialog = $('pasteDialog');
  $('pasteTitle').textContent = editingMaterial ? '编辑英文原文' : '粘贴英文原文';
  $('materialTitle').value = editingMaterial?.title ?? '';
  $('materialText').setCustomValidity('');
  $('materialText').value = editingMaterial?.text ?? '';
  dialog.showModal();
  $('materialText').focus();
}

document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => $(button.dataset.close).close()));
$('pasteOpen').addEventListener('click', () => openPaste(false));
$('editOpen').addEventListener('click', () => openPaste(true));
$('pasteForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const text = $('materialText').value.trim();
  if (!/[A-Za-z]/.test(text)) {
    $('materialText').setCustomValidity('请粘贴一段英文原文。');
    $('materialText').reportValidity();
    return;
  }
  const next = {title: $('materialTitle').value.trim() || '我的英语阅读', text, source: 'text'};
  setCustom(next);
  $('pasteDialog').close();
  openMaterial(next);
});
$('materialText').addEventListener('input', () => $('materialText').setCustomValidity(''));

$('demoNav').addEventListener('click', () => openMaterial(demo));
$('customNav').addEventListener('click', () => { if (custom) openMaterial(custom); });
$('readingNav').addEventListener('click', () => setView('reading'));
$('savedNav').addEventListener('click', () => setView('saved'));
$('wordMode').addEventListener('click', () => setMode('word'));
$('lineMode').addEventListener('click', () => setMode('line'));
$('detailClose').addEventListener('click', () => detail.classList.remove('is-open'));
$('exportSaved').addEventListener('click', exportSaved);

openMaterial(lastMaterial !== 'demo' && custom ? custom : demo);
refreshSaved();
