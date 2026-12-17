// ---------- заставка при запуске ----------
// 6 сцен — как страницы книги: рисунок «рисуется рукой», тезис проявляется по словам.
// Тексты сцен — src/content/splash.txt (DATA.splash), рисунки — SPLASH_ART ниже, в том же порядке.
// Касание ничего не делает до 5-й секунды (и до конца загрузки), потом внизу появляется «Коснитесь, чтобы начать».
// Без касания заставка закрывается сама через 10 секунд. «Уменьшение движения» — сразу последний кадр.
// Проверки: ?scene=1…6 — нужная сцена; window.__CHD_NOSPLASH — без заставки (tools/check.js); ?v= (самообновление) — без заставки.

// Рисунки: viewBox 0 0 320 220. s — линия чернилами, a — линия акцентом, f — мягкая заливка (проявляется), d — точка.
const SP_NAILS = (() => {
  const out = [];
  for (let r = 0; r < 4; r++) {
    const y = 150 + r * 9, x0 = 102 - r * 8;
    for (let i = 0; i < 9; i++) { const x = x0 + i * 19; out.push(['s', `M${x} ${y}L${x} ${y - 9}`], ['d', `M${x - 1.6} ${y - 9.5}h3.2`]); }
  }
  return out;
})();
const SPLASH_ART = [
  [ // 1. Литейный мост ночью: перила, фонарь, вспышка, фуражка на воде
    ['f', 'M10 120H310V128H10Z'],
    ['s', 'M10 100H310'], ['s', 'M10 120H310'], ['s', 'M10 128H310'],
    ['s', 'M30 100V120M55 100V120M80 100V120M105 100V120M130 100V120M180 100V120M205 100V120M230 100V120M255 100V120M280 100V120'],
    ['s', 'M40 128V188M140 128V188M240 128V188'],
    ['s', 'M40 150Q90 118 140 150'], ['s', 'M140 150Q190 118 240 150'], ['s', 'M240 150Q275 128 310 140'],
    ['s', 'M214 100V48'], ['s', 'M206 48H222L218 32H210Z'], ['s', 'M214 32V27'],
    ['a', 'M160 82V72M160 92V102M150 87H140M170 87H180M153 80L146 73M167 80L174 73'],
    ['s', 'M14 196Q26 190 38 196T62 196T86 196'], ['s', 'M150 198Q162 192 174 198T198 198T222 198T246 198T270 198T294 198'],
    ['s', 'M20 210Q32 204 44 210T68 210T92 210T116 210T140 210'], ['s', 'M200 210Q212 204 224 210T248 210T272 210T296 210'],
    ['f', 'M96 202Q108 186 122 202Z'], ['a', 'M90 203Q109 197 130 203'], ['a', 'M96 202Q108 186 122 202'],
  ],
  [ // 2. Первый сон: подвал, открытая дверь, поле
    ['f', 'M20 30H128V200H20Z'],
    ['s', 'M20 30H128V200H20Z'],
    ['s', 'M20 55H48M96 55H128M20 80H44M100 80H128M20 105H42M102 105H128M20 130H42M102 130H128M20 155H42M102 155H128M20 180H42M102 180H128'],
    ['s', 'M42 200V95Q42 70 72 68Q102 70 102 95V200'],
    ['a', 'M102 200L124 192V100L102 95'],
    ['s', 'M140 150H310'],
    ['a', 'M134 198Q180 184 230 156'],
    ['s', 'M160 176v-8M164 176v-5M190 188v-8M194 188v-5M250 170v-8M254 170v-5M284 184v-8M288 184v-5M222 196v-8M226 196v-5M172 162v-6M300 162v-6'],
    ['a', 'M206 165a4 4 0 1 0 0.1 0M262 156a4 4 0 1 0 0.1 0M296 172a4 4 0 1 0 0.1 0M178 192a4 4 0 1 0 0.1 0'],
    ['s', 'M262 72a18 18 0 1 0 0.1 0'],
    ['s', 'M262 44V34M262 100V110M234 72H224M290 72H300M242 52L235 45M282 52L289 45'],
  ],
  [ // 3. Мастерская: ткань, игла с ниткой, катушки, ножницы
    ['f', 'M112 186L138 154H204L222 186Z'],
    ['s', 'M14 186H306'],
    ['s', 'M112 186L138 154H204L222 186'], ['s', 'M156 154L148 186M186 154L192 186'],
    ['s', 'M40 186V128M74 186V128M36 128H78M36 186H78'], ['s', 'M40 138H74M40 148H74M40 158H74M40 168H74M40 178H74'],
    ['s', 'M88 186V150M106 186V150M85 150H109'], ['s', 'M88 158H106M88 166H106M88 174H106'],
    ['a', 'M150 44L222 100'], ['s', 'M152 42a4 3 38 1 0 0.1 0'],
    ['a', 'M150 44C120 20 92 52 112 78S140 116 106 150'],
    ['s', 'M268 176a9 9 0 1 0 0.1 0M292 172a9 9 0 1 0 0.1 0'], ['s', 'M266 167L250 128M286 165L244 134'],
  ],
  [ // 4. Четвёртый сон: дом под чугунно-хрустальным зданием, деревья
    ['f', 'M60 122Q160 34 260 122Z'],
    ['s', 'M14 196H306'],
    ['s', 'M60 122H260V196H60Z'],
    ['s', 'M60 122Q160 34 260 122'], ['s', 'M118 122Q160 66 202 122'],
    ['s', 'M90 98V122M120 82V122M200 82V122M230 98V122M160 78V122'],
    ['s', 'M80 122V196M100 122V196M120 122V196M140 122V196M160 122V196M180 122V196M200 122V196M220 122V196M240 122V196'],
    ['a', 'M80 160Q90 148 100 160M120 160Q130 148 140 160M160 160Q170 148 180 160M200 160Q210 148 220 160M240 160Q250 148 260 160M60 160Q70 148 80 160M100 160Q110 148 120 160M140 160Q150 148 160 160M180 160Q190 148 200 160M220 160Q230 148 240 160'],
    ['s', 'M34 196V164M286 196V164'],
    ['a', 'M34 166a14 14 0 1 0 0.1 0M286 166a14 14 0 1 0 0.1 0'],
  ],
  [ // 5. Рахметов: войлок с гвоздями, раскрытая книга
    ['f', 'M60 182H252L282 142H90Z'],
    ['s', 'M60 182H252L282 142H90Z'],
    ...SP_NAILS,
    ['s', 'M186 96Q206 88 226 96V122Q206 114 186 122Z'], ['s', 'M226 96Q246 88 266 96V122Q246 114 226 122Z'],
    ['s', 'M194 100Q206 96 218 100M194 107Q206 103 218 107M234 100Q246 96 258 100M234 107Q246 103 258 107'],
  ],
  [ // 6. Записка: лист с несколькими строками, чернильница с пером, свеча
    ['f', 'M96 46L232 36L244 170L108 180Z'],
    ['s', 'M96 46L232 36L244 170L108 180Z'],
    ['s', 'M112 66q8 -5 16 0t16 0t16 0t16 0t16 0t16 0M114 86q8 -5 16 0t16 0t16 0t16 0t16 0M116 106q8 -5 16 0t16 0t16 0t16 0t16 0t16 0M118 126q8 -5 16 0t16 0t16 0'],
    ['s', 'M28 188V166Q28 154 46 154Q64 154 64 166V188Z'], ['s', 'M38 154V146H54V154'],
    ['a', 'M48 150C44 112 36 82 22 46'], ['a', 'M30 66C20 72 22 86 30 96M26 56C36 60 40 74 36 88'],
    ['s', 'M276 188V124H292V188Z'], ['s', 'M270 188H298'],
    ['f', 'M284 120C276 110 280 100 284 90C288 100 292 110 284 120Z'], ['a', 'M284 120C276 110 280 100 284 90C288 100 292 110 284 120Z'],
    ['s', 'M284 84c-6 -10 6 -16 0 -26'],
  ],
];

const splash = (() => {
  const SKIP_AT = 5000, AUTO_AT = 10000;
  let el = null, ready = false, closing = false, loaded = document.readyState === 'complete', t0 = 0;
  const timers = [];
  const q = new URLSearchParams(location.search);
  const forced = +q.get('scene');
  const n = (typeof DATA !== 'undefined' && DATA.splash && DATA.splash.length) || 0;
  const on = () => !!el && !closing;
  if (!n || (!forced && (window.__CHD_NOSPLASH || q.get('splash') === '0' || q.has('v')))) return { on: () => false };

  // случайная сцена, но не та же, что в прошлый раз
  let last = -1;
  try { last = JSON.parse(localStorage.getItem('chd:splash') || '-1'); } catch (e) { /* нет хранилища */ }
  let idx = forced >= 1 && forced <= n ? forced - 1 : Math.floor(Math.random() * (n - (last >= 0 && last < n ? 1 : 0)));
  if (!(forced >= 1 && forced <= n) && last >= 0 && last < n && idx >= last) idx++;
  try { localStorage.setItem('chd:splash', JSON.stringify(idx)); } catch (e) { /* не страшно */ }

  const sc = DATA.splash[idx], art = SPLASH_ART[idx] || [];
  const e = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const D0 = 200, DRAW = 3000; // рисунок: с 0,2 до ~3,2 с
  const paths = art.map(([k, d], i) => {
    const delay = D0 + Math.round(i * (DRAW - 900) / Math.max(1, art.length - 1));
    const cls = k === 'f' ? 'sp-f' : k === 'a' ? 'sp-s sp-a' : k === 'd' ? 'sp-s sp-d' : 'sp-s';
    return `<path class="${cls}" d="${d}" pathLength="1" style="--d:${delay}ms"/>`;
  }).join('');
  // тезис — по словам; {цитата} — курсивом в «ёлочках». Кавычки и знаки после цитаты держатся за своё слово — не отрываются при переносе
  const W0 = 1300, WSTEP = 90;
  const chars = [];
  let inQ = false;
  for (const c of sc.text) {
    if (c === '{') { inQ = true; chars.push(['«', true]); } else if (c === '}') { chars.push(['»', true]); inQ = false; } else chars.push([c, inQ]);
  }
  const wordsArr = [];
  let cur = [];
  for (const ch of chars) { if (/\s/.test(ch[0])) { if (cur.length) wordsArr.push(cur); cur = []; } else cur.push(ch); }
  if (cur.length) wordsArr.push(cur);
  const thesis = wordsArr.map((wd, i) => {
    let html = '', run = '', it = null;
    const flush = () => { if (run) html += it ? `<i>${e(run)}</i>` : e(run); run = ''; };
    for (const [c, f] of wd) { if (f !== it) { flush(); it = f; } run += c; }
    flush();
    return `<span class="sp-w" style="--d:${W0 + i * WSTEP}ms">${html}</span>`;
  }).join(' ');

  el = document.createElement('div');
  el.id = 'splash';
  el.className = 'splash' + (calmNow() ? ' still' : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Заставка «Что делать?»');
  el.dataset.scene = String(idx + 1);
  el.innerHTML = '<div class="sp-page">'
    + `<div class="sp-kicker">${e(sc.kicker)}</div>`
    + `<svg class="sp-art" viewBox="0 0 320 220" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`
    + `<p class="sp-thesis">${thesis}</p>`
    + '<div class="sp-rule" aria-hidden="true"></div>'
    + '<h1 class="sp-title">Что делать?</h1>'
    + '<div class="sp-sub">Н. Г. Чернышевский · роман в тезисах</div>'
    + '</div>'
    + '<button type="button" class="sp-hint" tabindex="-1">Коснитесь, чтобы начать</button>';
  document.body.appendChild(el);
  document.documentElement.classList.add('splash-on');
  t0 = Date.now();

  function calmNow() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function maybeReady() {
    if (ready || closing || !loaded || Date.now() - t0 < SKIP_AT) return;
    ready = true;
    el.classList.add('ready');
    const b = el.querySelector('.sp-hint');
    b.tabIndex = 0;
    try { b.focus({ preventScroll: true }); } catch (x) { /* не страшно */ }
  }
  function close() {
    if (!el || closing) return;
    closing = true;
    timers.forEach(clearTimeout);
    el.classList.add('out');
    document.documentElement.classList.remove('splash-on');
    const gone = el;
    setTimeout(() => { gone.remove(); if (el === gone) el = null; }, calmNow() ? 0 : 350);
  }
  const tap = (ev) => { if (!ready) { ev.preventDefault(); return; } ev.preventDefault(); close(); };
  el.addEventListener('click', tap);
  el.addEventListener('keydown', (ev) => { if (ready && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); close(); } });
  if (!loaded) window.addEventListener('load', () => { loaded = true; maybeReady(); }, { once: true });
  timers.push(setTimeout(maybeReady, SKIP_AT), setTimeout(close, AUTO_AT));
  return { on, close, get ready() { return ready; }, get scene() { return idx + 1; } };
})();
window.__splash = splash;
