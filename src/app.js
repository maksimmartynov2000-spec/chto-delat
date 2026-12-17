'use strict';
// ===================== «Что делать?»: чтение тезисов, вопросы, итоги =====================
// DATA вставляется при сборке (tools/build.py):
//   chapters: [{id, kicker, title, short}] — части романа по порядку (P1–P3, G1–G6)
//   versions: [{id, name, desc, total, time, chapters: [{id, start, theses: [...], qs: [{id, kind, after, text, opts, why}]}]}]
//     kind: 'u' — на понимание (в счёт), 'n' — «что будет дальше?» (не в счёт); opts[0] — верный; after — после какого тезиса главы
//   discuss: {глава: [открытые вопросы к уроку]}

const KEY = 'chd:'; // на github.io у всех приложений владельца один адрес — ключи не должны пересекаться
let saveFail = false;
const store = {
  get(k, d) { try { const v = localStorage.getItem(KEY + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { saveFail = true; } },
  del(k) { try { localStorage.removeItem(KEY + k); } catch (e) { /* нет хранилища */ } },
};

const $ = (s, r) => (r || document).querySelector(s);
const app = $('#app');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rich = (t) => esc(t).replace(/\{([^{}]*)\}/g, '<q>$1</q>'); // {дословная цитата} → «курсив»
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
const calm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let toastTm = 0;
function toast(text, ms) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTm);
  toastTm = setTimeout(() => el.classList.remove('on'), ms || 2400);
}

const ICON = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16M4 12h16M4 17.5h11"/></svg>',
  aa: '<span class="aa" aria-hidden="true">А<small>а</small></span>',
};

const VERS = DATA.versions;
const VER = {};
VERS.forEach((v) => { VER[v.id] = v; v.chIdx = {}; v.chapters.forEach((c, i) => { v.chIdx[c.id] = i; }); });
const CHI = {};
DATA.chapters.forEach((c) => { CHI[c.id] = c; });

// ---------- прогресс одной версии ----------
// { rev: {глава: сколько тезисов открыто}, ans: {вопрос: выбранный вариант (0 — верный)}, ord: {вопрос: порядок вариантов},
//   fix: {вопрос: исправлен при повторении ошибок}, last: глава, которую открывали последней }
const S = {};
function st(vid) {
  if (!S[vid]) {
    const x = store.get('v:' + vid, null);
    S[vid] = x && typeof x === 'object' ? x : {};
    for (const k of ['rev', 'ans', 'ord', 'fix']) if (!S[vid][k] || typeof S[vid][k] !== 'object') S[vid][k] = {};
  }
  return S[vid];
}
const save = (vid) => store.set('v:' + vid, st(vid));

const chLen = (c) => c.theses.length;
const rev = (v, c) => Math.min(chLen(c), st(v.id).rev[c.id] || 0);
// до какого тезиса открывает кнопка «Дальше»: до ближайшего вопроса или до конца главы
function nextStop(c, r) {
  let m = chLen(c);
  for (const q of c.qs) if (q.after > r && q.after < m) m = q.after;
  return m;
}
function lastStop(c, r) { // начало последнего открытого куска
  let m = 0;
  for (const q of c.qs) if (q.after < r && q.after > m) m = q.after;
  return m;
}
function pending(v, c) {
  const s = st(v.id), r = rev(v, c);
  return c.qs.find((q) => q.after <= r && s.ans[q.id] === undefined) || null;
}
const chDone = (v, c) => rev(v, c) >= chLen(c) && !pending(v, c);
function stats(v) {
  const s = st(v.id);
  const o = { read: 0, uT: 0, uA: 0, uR: 0, nT: 0, nA: 0, nR: 0, done: true };
  for (const c of v.chapters) {
    o.read += rev(v, c);
    if (!chDone(v, c)) o.done = false;
    for (const q of c.qs) {
      const a = s.ans[q.id], u = q.kind === 'u';
      o[u ? 'uT' : 'nT']++;
      if (a !== undefined) { o[u ? 'uA' : 'nA']++; if (a === 0) o[u ? 'uR' : 'nR']++; }
    }
  }
  return o;
}
function mistakes(v) {
  const s = st(v.id), out = [];
  for (const c of v.chapters) for (const q of c.qs) {
    if (q.kind === 'u' && s.ans[q.id] !== undefined && s.ans[q.id] !== 0 && !s.fix[q.id]) out.push({ q, c });
  }
  return out;
}
function contCh(v) {
  const s = st(v.id);
  if (s.last && v.chIdx[s.last] !== undefined && !chDone(v, v.chapters[v.chIdx[s.last]])) return s.last;
  const c = v.chapters.find((x) => !chDone(v, x));
  return (c || v.chapters[0]).id;
}
function findQ(v, qid) {
  for (const c of v.chapters) for (const q of c.qs) if (q.id === qid) return { q, c };
  return null;
}

// ---------- экраны ----------
const UI = { view: 'home', ver: null, ch: null, sheet: null, rv: null, fresh: 0 };

function show(view, opts) {
  opts = opts || {};
  UI.view = view;
  if (view === 'home') viewHome();
  else if (view === 'read') viewRead();
  else if (view === 'end') viewEnd();
  else if (view === 'review') viewReview();
  store.set('ui', { view: view === 'review' ? 'end' : view, ver: UI.ver, ch: UI.ch });
  if (opts.keep) return;
  if (view === 'read' && opts.restore) restorePos();
  else window.scrollTo(0, 0);
}

function viewHome() {
  const BUILD_LABEL = esc(BUILD || '—');
  const cards = VERS.map((v) => {
    const s = stats(v), started = s.read > 0;
    const pct = (s.read / v.total) * 100;
    const meta = `${v.total} ${plural(v.total, 'тезис', 'тезиса', 'тезисов')} · ${esc(v.time)}`;
    let line = '';
    if (started) {
      line = s.done ? 'Прочитано целиком' : `Прочитано ${s.read}&nbsp;из&nbsp;${v.total}`;
      if (s.uA) line += ` · верных ответов ${s.uR}&nbsp;из&nbsp;${s.uA}`;
    }
    const main = !started ? 'Начать' : s.done ? 'Читать снова' : 'Продолжить';
    const res = started ? `<button type="button" class="btn ghost" data-a="res" data-ver="${v.id}">Итог</button>` : '';
    return `<article class="card ver" data-ver="${v.id}">
      <div class="ver-h"><h2>${esc(v.name)}</h2><span class="meta">${meta}</span></div>
      <p class="ver-d">${esc(v.desc)}</p>
      ${started ? `<div class="prog"><i style="width:${pct.toFixed(1)}%"></i></div><p class="ver-s">${line}</p>` : ''}
      <div class="ver-b"><button type="button" class="btn" data-a="open" data-ver="${v.id}">${main}</button>${res}</div>
    </article>`;
  }).join('');
  app.innerHTML = `<div class="wrap">
    <header class="hero">
      <div class="hero-top"><span class="kicker">Н.&nbsp;Г.&nbsp;Чернышевский</span>
        <button type="button" class="ic" data-a="settings" aria-label="Размер текста и тема">${ICON.aa}</button></div>
      <h1>Что делать?</h1>
      <p class="sub">Роман в&nbsp;тезисах. Каждая версия&nbsp;— весь роман от&nbsp;начала до&nbsp;конца, с&nbsp;вопросами по&nbsp;ходу чтения.</p>
    </header>
    <section class="vers">${cards}</section>
    <section class="card about">
      <h2>О романе</h2>
      <p>Николай Гаврилович Чернышевский написал «Что делать?» в&nbsp;1862–1863&nbsp;годах в&nbsp;Петропавловской крепости, где сидел под следствием. Роман напечатали в&nbsp;журнале «Современник» в&nbsp;1863&nbsp;году, а&nbsp;потом запретили; в&nbsp;России его снова издали только в&nbsp;начале XX&nbsp;века.</p>
      <p>Подзаголовок романа&nbsp;— «Из рассказов о&nbsp;новых людях». Пересказ сделан по&nbsp;тексту романа (издание «Литературные памятники», 1975). Слова в&nbsp;кавычках <q>курсивом</q>&nbsp;— дословные цитаты.</p>
    </section>
    <p class="foot">Версия ${BUILD_LABEL} · <button type="button" class="btn ghost" data-a="checkupd">проверить обновление</button></p>
  </div>`;
}

function bar(v, sub) {
  const s = stats(v);
  return `<header class="bar"><div class="bar-in">
    <button type="button" class="ic" data-a="home" aria-label="На главную">${ICON.back}</button>
    <div class="bar-t"><b>${esc(v.name)}</b><span>${esc(sub)}</span></div>
    <button type="button" class="ic" data-a="chapters" aria-label="Главы">${ICON.list}</button>
    <button type="button" class="ic" data-a="settings" aria-label="Размер текста и тема">${ICON.aa}</button>
  </div><div class="bar-p"><i style="width:${((s.read / v.total) * 100).toFixed(1)}%"></i></div></header>`;
}

function qHtml(v, q) {
  const s = st(v.id);
  if (!Array.isArray(s.ord[q.id]) || s.ord[q.id].length !== 4) { s.ord[q.id] = shuffle([0, 1, 2, 3]); save(v.id); }
  const a = s.ans[q.id], done = a !== undefined, kn = q.kind === 'n';
  const btns = s.ord[q.id].map((o) => {
    const cls = !done ? '' : o === 0 ? ' good' : o === a ? ' bad' : ' dim';
    return `<button type="button" class="opt${cls}" data-q="${q.id}" data-o="${o}"${done ? ' disabled' : ''}>${esc(q.opts[o])}</button>`;
  }).join('');
  let res = '';
  if (done) {
    const good = a === 0;
    const verdict = kn ? (good ? 'Угадали!' : 'Не угадали — бывает') : good ? 'Верно' : 'Неверно';
    res = `<p class="verdict${good ? ' good' : kn ? '' : ' bad'}">${verdict}</p><p class="why">${esc(q.why)}</p>`;
  }
  return `<section class="q${done ? ' done' : ''}" id="q-${q.id}">
    <div class="q-k">${kn ? 'Что будет дальше?' : 'Вопрос'}</div>
    <p class="q-t">${esc(q.text)}</p>${kn && !done ? '<p class="q-note">Попробуйте угадать — этот вопрос не идёт в счёт.</p>' : ''}
    <div class="opts">${btns}</div>${res}
  </section>`;
}

function chEndHtml(v, c) {
  const i = v.chIdx[c.id], nx = v.chapters[i + 1];
  const dq = (DATA.discuss && DATA.discuss[c.id]) || [];
  const disc = dq.length ? `<section class="disc"><div class="q-k">К уроку</div>
      <p>Подумайте, что вы скажете. Правильного ответа здесь нет — важны ваши доводы из текста.</p>
      <ol>${dq.map((x) => `<li>${rich(x)}</li>`).join('')}</ol></section>` : '';
  const btn = nx
    ? `<button type="button" class="btn wide" data-a="nextch"><span>Дальше<span class="next-k">${esc(CHI[nx.id].short)}</span></span></button>`
    : `<p class="muted" style="text-align:center;font-family:var(--serif);font-size:20px;margin:6px 0 16px">Конец романа</p><button type="button" class="btn wide" data-a="end">Итог</button>`;
  return `<div class="chend">${disc}${btn}</div>`;
}

function viewRead() {
  const v = VER[UI.ver], c = v.chapters[v.chIdx[UI.ch]], s = st(v.id), info = CHI[c.id];
  if (!s.rev[c.id]) s.rev[c.id] = nextStop(c, 0); // первый кусок главы открыт сразу
  s.last = c.id;
  save(v.id);
  const r = rev(v, c);
  const at = {};
  c.qs.forEach((q) => { (at[q.after] = at[q.after] || []).push(q); });
  let feed = '';
  for (let i = 0; i < r; i++) {
    const n = c.start + i + 1;
    feed += `<p class="th${UI.fresh && i >= UI.fresh - 1 ? ' new' : ''}" id="t${n}" data-k="${n}"><span class="n">${n}</span>${rich(c.theses[i])}</p>`;
    for (const q of at[i + 1] || []) feed += qHtml(v, q);
  }
  UI.fresh = 0;
  let tail = '';
  if (!pending(v, c)) {
    tail = r < chLen(c) ? '<div class="more"><button type="button" class="btn wide" data-a="more">Дальше</button></div>' : chEndHtml(v, c);
  }
  app.innerHTML = `${bar(v, info.short)}
    <div class="wrap">
      <div class="ch-head"><span class="ch-k">${esc(info.kicker)}</span><h1>${esc(info.title)}</h1></div>
      <div class="feed">${feed}</div>${tail}
    </div>`;
}

function viewEnd() {
  const v = VER[UI.ver], s = stats(v), m = mistakes(v);
  let body = '';
  if (s.uA) {
    body += `<div class="score">${s.uR}&nbsp;из&nbsp;${s.uA}</div><p class="sub2">верных ответов с первого раза${s.uA < s.uT ? ` · отвечено ${s.uA}&nbsp;из&nbsp;${s.uT}` : ''}</p>`;
  } else body += '<p>Пока нет ответов на вопросы — они встретятся по ходу чтения.</p>';
  if (s.nA) body += `<p class="sub2">Угадали, что будет дальше: ${s.nR}&nbsp;из&nbsp;${s.nA}</p>`;
  if (!m.length && s.uA) body += '<p style="margin-top:14px">Ошибок нет.</p>';
  // главные кнопки — сразу под счётом, список ошибок — ниже (их может быть несколько десятков)
  const main = [
    m.length ? `<button type="button" class="btn wide" data-a="review">Повторить ошибки (${m.length})</button>` : '',
    !s.done ? `<button type="button" class="btn wide${m.length ? ' sec' : ''}" data-a="open" data-ver="${v.id}">Продолжить чтение</button>` : '',
  ].join('');
  const list = m.length ? '<p style="margin-top:22px"><b>Ошибки.</b> Повторите их, пока не будет ни одной.</p>'
    + m.map(({ q, c }) => `<div class="err"><b>${esc(q.text)}</b><span class="ok">${esc(q.opts[0])}</span><small>${esc(CHI[c.id].short)}</small></div>`).join('') : '';
  app.innerHTML = `${bar(v, 'Итог')}
    <div class="wrap"><section class="card res" style="margin-top:20px">
      <div class="top-line"><span>Прочитано ${s.read}&nbsp;из&nbsp;${v.total}</span><span>${s.done ? 'весь роман' : ''}</span></div>
      <div class="prog big"><i style="width:${((s.read / v.total) * 100).toFixed(1)}%"></i></div>
      <h2>Итог</h2>${body}
      ${main ? `<div class="stack">${main}</div>` : ''}
      ${list}
      <div class="stack">
        <button type="button" class="btn wide sec" data-a="reset">Начать «${esc(v.name)}» заново</button>
        <button type="button" class="btn wide ghost" data-a="home">На главную</button>
      </div>
    </section></div>`;
}

function viewReview() {
  const v = VER[UI.ver], R = UI.rv;
  const it = findQ(v, R.list[R.i]);
  if (!it) { show('end'); return; }
  const { q, c } = it;
  if (!R.ord[q.id]) R.ord[q.id] = shuffle([0, 1, 2, 3]);
  const a = R.ans[q.id], done = a !== undefined;
  const btns = R.ord[q.id].map((o) => {
    const cls = !done ? '' : o === 0 ? ' good' : o === a ? ' bad' : ' dim';
    return `<button type="button" class="opt${cls}" data-q="${q.id}" data-o="${o}"${done ? ' disabled' : ''}>${esc(q.opts[o])}</button>`;
  }).join('');
  const last = R.i >= R.list.length - 1;
  app.innerHTML = `${bar(v, 'Повторение ошибок')}
    <div class="wrap"><section class="q" style="margin-top:20px">
      <div class="top-line"><span>${esc(CHI[c.id].short)}</span><span>${R.i + 1} из ${R.list.length}</span></div>
      <p class="q-t">${esc(q.text)}</p>
      <div class="opts">${btns}</div>
      ${done ? `<p class="verdict ${a === 0 ? 'good' : 'bad'}">${a === 0 ? 'Верно' : 'Неверно'}</p><p class="why">${esc(q.why)}</p>
      <div class="stack"><button type="button" class="btn wide" data-a="rnext">${last ? 'Итог' : 'Дальше'}</button></div>` : ''}
    </section>
    <button type="button" class="btn ghost" data-a="end">← К итогу</button></div>`;
}

// ---------- окна ----------
function sheetHtml(kind) {
  const grip = '<div class="sh-grip"></div>';
  if (kind === 'settings') {
    const size = store.get('size', 1), theme = store.get('theme', 'auto');
    return `${grip}<h2>Текст и тема</h2>
      <h3>Размер текста</h3>
      <div class="seg" role="group" aria-label="Размер текста">${[0, 1, 2].map((n) => `<button type="button" class="s${n}" data-fs="${n}" aria-pressed="${size === n}" aria-label="${['Мельче', 'Обычный', 'Крупнее'][n]}">А</button>`).join('')}</div>
      <p class="sample">Вера Павловна выросла в&nbsp;многоэтажном доме на&nbsp;Гороховой.</p>
      <h3>Тема</h3>
      <div class="seg" role="group" aria-label="Тема">${[['auto', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(([k, t]) => `<button type="button" data-theme-set="${k}" aria-pressed="${theme === k}">${t}</button>`).join('')}</div>
      <div class="stack"><button type="button" class="btn wide" data-a="close">Готово</button></div>`;
  }
  if (kind === 'chapters') {
    const v = VER[UI.ver];
    return `${grip}<h2>Главы · ${esc(v.name)}</h2><div class="chl">${v.chapters.map((c) => {
      const info = CHI[c.id], r = rev(v, c), d = chDone(v, c);
      return `<button type="button" class="chrow${c.id === UI.ch && UI.view === 'read' ? ' cur' : ''}" data-a="goch" data-ch="${c.id}">
        <span class="k">${esc(info.kicker)}</span><span class="t">${esc(info.title)}</span>
        <span class="p${d ? ' done' : ''}">${d ? '✓' : `${r}/${chLen(c)}`}</span></button>`;
    }).join('')}</div><div class="stack"><button type="button" class="btn wide sec" data-a="close">Закрыть</button></div>`;
  }
  if (kind === 'reset') {
    const v = VER[UI.ver];
    return `${grip}<h2>Начать «${esc(v.name)}» заново?</h2>
      <p>Место чтения и ответы на вопросы в этой версии сотрутся. Другие версии останутся как есть.</p>
      <div class="stack"><button type="button" class="btn wide danger" data-a="reset-yes">Начать заново</button>
      <button type="button" class="btn wide sec" data-a="close">Отмена</button></div>`;
  }
  return '';
}
function openSheet(kind) {
  UI.sheet = kind;
  $('#sheet').innerHTML = sheetHtml(kind);
  $('#sheet').setAttribute('aria-label', { settings: 'Текст и тема', chapters: 'Главы', reset: 'Начать заново' }[kind] || '');
  $('#veil').hidden = false;
  $('#sheet').hidden = false;
  $('#sheet').scrollTop = 0;
}
function closeSheet() {
  UI.sheet = null;
  $('#veil').hidden = true;
  $('#sheet').hidden = true;
  $('#sheet').innerHTML = '';
}

// ---------- настройки ----------
function applyTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}
function applySize(n) {
  if (n === 0 || n === 2) document.documentElement.dataset.size = String(n);
  else delete document.documentElement.dataset.size;
}

// ---------- место чтения ----------
let posTm = 0;
function savePos() {
  if (UI.view !== 'read') return;
  const top = ($('.bar') ? $('.bar').getBoundingClientRect().bottom : 0) + 8;
  let k = null;
  for (const el of document.querySelectorAll('.th')) {
    if (el.getBoundingClientRect().bottom > top) { k = +el.dataset.k; break; }
  }
  if (k !== null) store.set('pos:' + UI.ver, { ch: UI.ch, k });
}
function restorePos() {
  const p = store.get('pos:' + UI.ver, null);
  const v = VER[UI.ver], c = v.chapters[v.chIdx[UI.ch]];
  let el = p && p.ch === UI.ch ? document.getElementById('t' + p.k) : null;
  // вопрос без ответа выше места чтения (например, после правки текста вопроса) — показать его: без ответа дальше не пускает
  const pq = pending(v, c), qe = pq && document.getElementById('q-' + pq.id);
  if (qe && (!el || (el.compareDocumentPosition(qe) & Node.DOCUMENT_POSITION_PRECEDING))) el = qe;
  if (!el) {
    const r = rev(v, c), from = lastStop(c, r);
    el = from > 0 ? document.getElementById('t' + (c.start + from + 1)) : null;
  }
  if (el) el.scrollIntoView({ block: 'start' });
  else window.scrollTo(0, 0);
}
window.addEventListener('scroll', () => { clearTimeout(posTm); posTm = setTimeout(savePos, 250); }, { passive: true });

// ---------- действия ----------
function answer(qid, o) {
  const v = VER[UI.ver];
  if (UI.view === 'review') {
    const R = UI.rv;
    if (R.ans[qid] !== undefined) return;
    R.ans[qid] = o;
    if (o === 0) { st(v.id).fix[qid] = true; save(v.id); }
    show('review', { keep: true });
    const b = $('[data-a="rnext"]');
    if (b) b.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
    return;
  }
  const s = st(v.id);
  if (s.ans[qid] !== undefined) return;
  s.ans[qid] = o;
  save(v.id);
  show('read', { keep: true });
  const target = $('.more') || $('.chend') || document.getElementById('q-' + qid);
  if (target) target.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
}

function act(a, el) {
  const v = UI.ver ? VER[UI.ver] : null;
  if (a === 'open') {
    UI.ver = el.dataset.ver;
    UI.ch = contCh(VER[UI.ver]);
    show('read', { restore: true });
  } else if (a === 'res') {
    UI.ver = el.dataset.ver;
    show('end');
  } else if (a === 'home') {
    savePos();
    show('home');
  } else if (a === 'more') {
    const c = v.chapters[v.chIdx[UI.ch]], s = st(v.id), r = rev(v, c);
    if (pending(v, c) || r >= chLen(c)) return;
    s.rev[c.id] = nextStop(c, r);
    save(v.id);
    UI.fresh = r + 1;
    show('read', { keep: true });
    const first = document.getElementById('t' + (c.start + r + 1));
    if (first) first.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  } else if (a === 'nextch') {
    const i = v.chIdx[UI.ch];
    if (v.chapters[i + 1]) { UI.ch = v.chapters[i + 1].id; show('read'); }
  } else if (a === 'end') {
    show('end');
  } else if (a === 'review') {
    const m = mistakes(v);
    if (!m.length) return;
    UI.rv = { list: m.map((x) => x.q.id), i: 0, ans: {}, ord: {} };
    show('review');
  } else if (a === 'rnext') {
    if (UI.rv.i < UI.rv.list.length - 1) { UI.rv.i++; show('review'); } else show('end');
  } else if (a === 'reset') {
    openSheet('reset');
  } else if (a === 'reset-yes') {
    S[v.id] = { rev: {}, ans: {}, ord: {}, fix: {} };
    save(v.id);
    store.del('pos:' + v.id);
    closeSheet();
    UI.ch = v.chapters[0].id;
    show('read');
    toast('Версия «' + v.name + '» — с самого начала');
  } else if (a === 'chapters') {
    openSheet('chapters');
  } else if (a === 'goch') {
    closeSheet();
    savePos();
    UI.ch = el.dataset.ch;
    show('read', { restore: true });
  } else if (a === 'settings') {
    openSheet('settings');
  } else if (a === 'close') {
    closeSheet();
  } else if (a === 'checkupd') {
    if (!UPD_ON) { toast('Проверка работает только на сайте'); return; }
    toast('Проверяю…', 1200);
    updCheck(true).then((f) => { if (!f) toast('Это последняя версия'); });
  }
}

document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-o]');
  if (o) { if (!o.disabled) answer(o.dataset.q, +o.dataset.o); return; }
  const z = e.target.closest('button[data-fs]'); // не data-size: такой атрибут стоит у <html>
  if (z) {
    const n = +z.dataset.fs;
    store.set('size', n);
    applySize(n);
    document.querySelectorAll('button[data-fs]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.fs === n)));
    return;
  }
  const t = e.target.closest('button[data-theme-set]');
  if (t) {
    store.set('theme', t.dataset.themeSet);
    applyTheme(t.dataset.themeSet);
    document.querySelectorAll('button[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeSet === t.dataset.themeSet)));
    return;
  }
  const b = e.target.closest('button[data-a]');
  if (b) act(b.dataset.a, b);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && UI.sheet) closeSheet(); });
$('#veil').addEventListener('click', closeSheet);

// ---------- самообновление ----------
// В начале index.html лежит метка сборки <meta name="app-build">, её ставит tools/stamp.py.
// При открытии, при возврате в приложение и раз в 10 минут скачиваем начало свежего index.html и сравниваем метки.
// Новая сборка: человек ничем не занят (главный экран, итог) — перезагружаемся сразу; читает или открыто окно — плашка «Обновить».
const BUILD = (document.querySelector('meta[name="app-build"]') || {}).content || '';
const UPD_ON = !!BUILD && BUILD !== 'dev' && /^https?:$/.test(location.protocol);
const UPD_KEY = KEY + 'upd';
let updNew = null, updAt = 0, updBusy = false, updGoing = false;

window.appBusy = () => splash.on() || !!UI.sheet || UI.view === 'read' || UI.view === 'review';
function isBusy() {
  const a = document.activeElement;
  if (a && (a.matches('input, textarea, select') || a.isContentEditable)) return true;
  try { return !!window.appBusy(); } catch (e) { return false; }
}
const updGet = () => { try { return JSON.parse(sessionStorage.getItem(UPD_KEY) || 'null'); } catch (e) { return null; } };
const updPut = (v) => { try { if (v) sessionStorage.setItem(UPD_KEY, JSON.stringify(v)); else sessionStorage.removeItem(UPD_KEY); } catch (e) { /* нет хранилища */ } };

async function updCheck(force) {
  if (!UPD_ON || updBusy || updGoing || (!force && Date.now() - updAt < 60000) || navigator.onLine === false) return null;
  updBusy = true;
  updAt = Date.now();
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const tm = setTimeout(() => ctl && ctl.abort(), 9000);
  let found = null;
  try {
    // ?upd=время — мимо кэша браузера, GitHub Pages и service worker
    const r = await fetch(location.pathname + '?upd=' + Date.now(), { cache: 'no-store', headers: { Range: 'bytes=0-4095' }, signal: ctl ? ctl.signal : undefined });
    let txt = '';
    if (r.body && r.body.getReader && typeof TextDecoder === 'function') {
      const rd = r.body.getReader(), dec = new TextDecoder();
      while (txt.length < 16384) {
        const x = await rd.read();
        if (x.done) break;
        txt += dec.decode(x.value, { stream: true });
        if (/name="app-build" content="[^"]*"/.test(txt)) break;
      }
      try { rd.cancel(); } catch (e) { /* уже закрыт */ }
    } else txt = (await r.text()).slice(0, 16384);
    const m = (r.ok || r.status === 206) && txt.match(/name="app-build" content="([^"]+)"/);
    if (m && m[1] !== BUILD && m[1] !== 'dev') { found = updNew = m[1]; updTick(); }
  } catch (e) { /* нет связи — проверим в следующий раз */ }
  clearTimeout(tm);
  updBusy = false;
  return found;
}
function updTick() {
  if (!updNew || updGoing) return;
  const tried = updGet();
  // защита от петли: если уже дважды за 10 минут пытались обновиться до этой сборки — только плашка
  const looping = tried && tried.to === updNew && tried.n >= 2 && Date.now() - tried.at < 600000;
  if (isBusy() || looping) updBar(true); else updGo();
}
function updGo() {
  if (!updNew || updGoing) return;
  updGoing = true;
  savePos();
  const tried = updGet();
  updPut({ to: updNew, at: Date.now(), n: tried && tried.to === updNew ? (tried.n || 0) + 1 : 1 });
  toast('Обновляю приложение…', 2000);
  setTimeout(() => location.replace(location.pathname + '?v=' + encodeURIComponent(updNew) + location.hash), 600);
}
function updBar(on) {
  let el = document.getElementById('updbar');
  if (!on) { if (el) el.remove(); return; }
  if (el) return;
  el = document.createElement('div');
  el.id = 'updbar';
  el.setAttribute('role', 'status');
  el.innerHTML = '<span><b>Вышла новая версия</b><small>Место чтения сохранится</small></span>'
    + '<button type="button" class="btn" data-upd="go">Обновить</button>'
    + '<button type="button" class="x" data-upd="x" aria-label="Позже">✕</button>';
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-upd]');
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.upd === 'go') updGo(); else { el.remove(); updNew = null; }
  });
  document.body.appendChild(el);
}

// ---------- запуск ----------
function boot() {
  applyTheme(store.get('theme', 'auto'));
  applySize(store.get('size', 1));
  const u = store.get('ui', null);
  if (u && VER[u.ver] && u.view === 'read' && VER[u.ver].chIdx[u.ch] !== undefined) {
    UI.ver = u.ver;
    UI.ch = u.ch;
    show('read', { restore: true });
  } else if (u && VER[u.ver] && u.view === 'end') {
    UI.ver = u.ver;
    show('end');
  } else show('home');
  if (UPD_ON) {
    const was = updGet();
    if (was && was.to === BUILD) { updPut(null); setTimeout(() => toast('Приложение обновлено'), 500); }
    if (/[?&]v=/.test(location.search) && history.replaceState) { try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* не страшно */ } }
    setTimeout(() => updCheck(true), 1500);
    setInterval(() => { if (document.visibilityState === 'visible') updCheck(); }, 600000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') updCheck(true); else savePos();
    });
    window.addEventListener('pageshow', (e) => { if (e.persisted) updCheck(true); });
    window.addEventListener('online', () => updCheck(true));
  }
  if ('serviceWorker' in navigator && /^https:$/.test(location.protocol)) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* без офлайна */ }); });
  }
  if (saveFail) toast('Не получается сохранять прогресс: возможно, включён частный режим браузера', 6000);
}

// для проверок (tools/check.js)
window.__app = { get build() { return BUILD; }, get on() { return UPD_ON; }, get found() { return updNew; }, check: () => updCheck(true), busy: isBusy, ui: UI, st, stats, mistakes, DATA };
window.__upd = window.__app;
boot();
