// Проверка приложения в браузере: вид на телефонах, планшетах и компьютере (обе ориентации, светлая и тёмная тема),
// чтение всех трёх версий от начала до конца (каждый кусок, каждый вопрос), конец главы и «К уроку», итог,
// повторение ошибок, окна (главы, текст и тема, начать заново), сохранение места чтения, самообновление
// и работа без интернета. Скриншоты — в .work/check/ (посмотреть их глазами).
// Запуск: node tools/check.js                      — всё (несколько минут; нужен Playwright)
//         node tools/check.js quick                — только iPhone 15 и iPad Pro 11
//         node tools/check.js --html=.work/x.html  — проверить другую сборку (без проверки числа тезисов)
//         node tools/check.js -v                   — печатать и пройденные проверки
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WORK = path.join(ROOT, '.work', 'check');
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });
const QUICK = process.argv.includes('quick');
const VERBOSE = process.argv.includes('-v');
const HTML = (process.argv.find((a) => a.startsWith('--html=')) || '').slice(7);

// копия сайта во временной папке: в ней меняем метку, чтобы изобразить «вышла новая версия»
const SITE = path.join(ROOT, '.work', 'site');
fs.rmSync(SITE, { recursive: true, force: true });
fs.mkdirSync(SITE, { recursive: true });
const SRC = fs.readFileSync(HTML ? path.resolve(ROOT, HTML) : path.join(ROOT, 'index.html'), 'utf8');
const put = (build) => fs.writeFileSync(path.join(SITE, 'index.html'), SRC.replace(/(name="app-build" content=")[^"]*/, '$1' + build));
for (const f of ['sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) fs.copyFileSync(path.join(ROOT, f), path.join(SITE, f));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const p = path.join(SITE, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(SITE) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(fs.readFileSync(p));
});

let fails = 0, passed = 0;
const ok = (cond, what) => { if (!cond) { console.log('  ✗ ' + what); fails++; } else { passed++; if (VERBOSE) console.log('  ✓ ' + what); } return cond; };

const DEVICES = [
  ['iphone15', 393, 852], ['ipadpro11', 834, 1194], ['ipadpro11-land', 1194, 834], ['ipadmini', 744, 1133],
  ['iphone-se', 375, 667], ['small', 360, 640], ['iphone15-land', 852, 393], ['desktop', 1440, 900],
];
// на этих устройствах читаем все три версии целиком (на остальных — краткую)
const FULL_READ = ['iphone15', 'small', 'ipadpro11'];

async function layoutOk(page, label, w) {
  const r = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetParent || el.getClientRects().length);
    const sw = document.documentElement.scrollWidth;
    const small = [...document.querySelectorAll('body *')].filter((el) => {
      if (!vis(el) || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
      return parseFloat(getComputedStyle(el).fontSize) < 15;
    }).map((el) => el.className || el.tagName);
    const btns = [...document.querySelectorAll('button')].filter(vis).filter((b) => { const q = b.getBoundingClientRect(); return q.height < 44 || q.width < 44; })
      .map((b) => b.textContent.trim().slice(0, 20) || b.className);
    const over = [...document.querySelectorAll('.opt, .btn, .chrow')].filter(vis).filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim().slice(0, 40));
    const txt = document.body.innerText;
    const junk = (txt.match(/[{}]|\bundefined\b|\bNaN\b|\bnull\b|\[object/g) || []).slice(0, 3);
    return { sw, small, btns, over, junk };
  });
  ok(r.sw <= w, `${label}: нет прокрутки вбок (${r.sw} ≤ ${w})`);
  ok(r.small.length === 0, `${label}: нет текста мельче 15px ${r.small.slice(0, 3).join(', ')}`);
  ok(r.btns.length === 0, `${label}: кнопки не меньше 44px ${r.btns.slice(0, 4).join(' | ')}`);
  ok(r.over.length === 0, `${label}: надписи помещаются в кнопки ${r.over.slice(0, 2).join(' | ')}`);
  ok(r.junk.length === 0, `${label}: в тексте нет служебных знаков ${r.junk.join(' ')}`);
}

// Прочитать версию от начала до конца. Ответы: по очереди верный и неверный (n-й вопрос «на понимание» — верно, если n чётное).
// Возвращает, сколько вопросов «на понимание» отвечено и сколько из них верно.
async function readThrough(page, vid, L, w, o) {
  o = o || {};
  await page.click(`[data-a="open"][data-ver="${vid}"]`);
  await page.waitForSelector('.feed');
  const info = await page.evaluate((v) => { const x = window.__app.DATA.versions.find((y) => y.id === v); return { total: x.total, ch: x.chapters.map((c) => ({ id: c.id, start: c.start, n: c.theses.length, nq: c.qs.length, q: c.qs.map((q) => [q.after, q.kind]) })) }; }, vid);
  let uA = 0, uR = 0, nA = 0, steps = 0, chi = 0, shotQ = false;
  for (;;) {
    if (++steps > 2000) { ok(false, `${L} ${vid}: чтение не заканчивается`); break; }
    const q = await page.$('.q:not(.done)');
    if (q) {
      const kind = await q.$eval('.q-k', (e) => e.textContent);
      const u = kind === 'Вопрос';
      if (o.check) await layoutOk(page, `${L} ${vid} вопрос ${uA + nA + 1}`, w);
      const right = u ? uA % 2 === 0 : true;
      const btn = right ? await q.$('.opt[data-o="0"]') : await q.$('.opt:not([data-o="0"])');
      await btn.click();
      if (u) { uA++; if (right) uR++; } else nA++;
      await page.waitForSelector(`#${await q.getAttribute('id')}.done`);
      if (o.shots && !shotQ && u && !right) { shotQ = true; await o.shot(`read-${vid}-answer`); }
      continue;
    }
    const more = await page.$('[data-a="more"]');
    if (more) { await more.click(); continue; }
    // конец главы: номера тезисов идут подряд, все тезисы и вопросы главы на экране
    const c = info.ch[chi];
    const nums = await page.$$eval('.feed .th', (els) => els.map((e) => +e.dataset.k));
    ok(nums.length === c.n && nums.every((x, i) => x === c.start + i + 1), `${L} ${vid} ${c.id}: тезисы ${c.start + 1}–${c.start + c.n} на месте (${nums.length})`);
    ok(await page.$$eval('.feed .q.done', (e) => e.length) === c.nq, `${L} ${vid} ${c.id}: все ${c.nq} вопросов отвечены`);
    if (o.check) await layoutOk(page, `${L} ${vid} конец ${c.id}`, w);
    if (o.shots && chi === 3) await o.shot(`read-${vid}-chend`);
    chi++;
    const nx = await page.$('[data-a="nextch"]');
    if (nx) { await nx.click(); await page.waitForSelector('.feed'); continue; }
    break;
  }
  ok(chi === info.ch.length, `${L} ${vid}: прочитаны все части (${chi} из ${info.ch.length})`);
  const s = await page.evaluate((v) => window.__app.stats(window.__app.DATA.versions.find((x) => x.id === v)), vid);
  ok(s.read === info.total && s.done, `${L} ${vid}: прочитано ${s.read} из ${info.total}, версия отмечена прочитанной`);
  ok(s.uA === uA && s.uR === uR && s.nA === nA, `${L} ${vid}: ответы посчитаны верно (${s.uR}/${s.uA}, «дальше» ${s.nA})`);
  ok(await page.isVisible('text=Конец романа'), `${L} ${vid}: в конце — «Конец романа»`);
  return { uA, uR, nA, total: info.total };
}

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  // заставку проверяет tools/splash-check.js; в остальных проверках она не нужна
  const newCtx = browser.newContext.bind(browser);
  browser.newContext = async (o) => { const c = await newCtx(o); await c.addInitScript(() => { window.__CHD_NOSPLASH = 1; }); return c; };
  put('2026-01-01·aaaaaaaa');

  // ---------- данные ----------
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(url);
    const d = await page.evaluate(() => {
      const D = window.__app.DATA, out = [];
      const ids = D.chapters.map((c) => c.id);
      for (const v of D.versions) {
        let n = 0;
        const qids = new Set();
        v.chapters.forEach((c, i) => {
          if (c.start !== n) out.push(`${v.id} ${c.id}: начало ${c.start}, а должно быть ${n}`);
          n += c.theses.length;
          if (!c.theses.length) out.push(`${v.id} ${c.id}: пустая часть`);
          if (i && ids.indexOf(c.id) <= ids.indexOf(v.chapters[i - 1].id)) out.push(`${v.id}: части не по порядку`);
          for (const q of c.qs) {
            if (q.opts.length !== 4 || new Set(q.opts).size !== 4) out.push(`${v.id} ${q.text}: нужно 4 разных варианта`);
            if (!(q.after >= 1 && q.after <= c.theses.length)) out.push(`${v.id} ${q.text}: вопрос вне части`);
            if (!q.why) out.push(`${v.id} ${q.text}: нет пояснения`);
            if (qids.has(q.id)) out.push(`${v.id}: повторяется номер вопроса ${q.id}`);
            qids.add(q.id);
          }
        });
        if (n !== v.total) out.push(`${v.id}: тезисов ${n}, а в total ${v.total}`);
      }
      return { out, totals: D.versions.map((v) => [v.id, v.total]), disc: Object.keys(D.discuss || {}) };
    });
    ok(d.out.length === 0, 'данные в порядке ' + d.out.slice(0, 4).join('; '));
    if (!HTML) {
      ok(JSON.stringify(d.totals) === JSON.stringify([['short', 50], ['mid', 150], ['full', 500]]), `версии: 50, 150 и 500 тезисов (${JSON.stringify(d.totals)})`);
      ok(['P3', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6'].every((k) => d.disc.includes(k)), `вопросы к уроку есть у пролога и всех глав (${d.disc.join(' ')})`);
    }
    await ctx.close();
  }

  // ---------- вид и чтение на всех устройствах ----------
  for (const [name, w, h] of QUICK ? DEVICES.slice(0, 2) : DEVICES) {
    for (const scheme of ['light', 'dark']) {
      const main = scheme === 'light' || name === 'iphone15';
      const full = FULL_READ.includes(name) && (scheme === 'light' || name === 'iphone15');
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1, hasTouch: w < 1400, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      const L = `${name} ${scheme}`;
      const shot = async (s, fullPage) => { if (main) await page.screenshot({ path: path.join(WORK, `${name}-${scheme}-${s}.png`), fullPage: !!fullPage }); };
      await page.goto(url);
      await page.waitForSelector('.hero');
      await layoutOk(page, L + ' главная', w); await shot('0home', true);

      // окно «Текст и тема»: три размера
      await page.click('.hero [data-a="settings"]');
      await layoutOk(page, L + ' окно «Текст и тема»', w); await shot('1settings');
      for (const [n, px] of [[2, 22], [0, 17], [1, 19]]) {
        await page.click(`[data-fs="${n}"]`);
        const fs2 = await page.$eval('.sample', (e) => parseFloat(getComputedStyle(e).fontSize));
        ok(fs2 === px, `${L}: размер текста ${n} — ${px}px (${fs2})`);
      }
      await page.click('#veil', { position: { x: 5, y: 5 } });
      ok(await page.isHidden('#sheet'), `${L}: окно закрывается касанием мимо`);

      // чтение: краткая версия везде, на главных устройствах — все три
      const vids = full ? ['short', 'mid', 'full'] : ['short'];
      for (const vid of vids) {
        const r = await readThrough(page, vid, L, w, { check: vid === 'short' || name === 'iphone15', shots: vid === 'full' || (vid === 'short' && !full), shot });
        if (vid === vids[0]) await shot('2read-end');
        await page.click('[data-a="end"]');
        await page.waitForSelector('.score');
        ok((await page.textContent('.score')).replace(/\s/g, ' ') === `${r.uR} из ${r.uA}`, `${L} ${vid}: итог ${r.uR} из ${r.uA}`);
        await layoutOk(page, `${L} ${vid} итог`, w); if (vid === vids[0]) await shot('3end', true);
        const nm = r.uA - r.uR;
        if (nm) {
          ok(await page.$$eval('.err', (e) => e.length) === nm, `${L} ${vid}: в итоге ${nm} ошибок`);
          await page.click('[data-a="review"]');
          for (let i = 0; i < nm; i++) {
            await page.waitForSelector('.q .opt');
            if (i === 0) { await layoutOk(page, `${L} ${vid} повторение`, w); if (vid === vids[0]) await shot('4review'); }
            await page.click('.q .opt[data-o="0"]');
            await page.click('[data-a="rnext"]');
          }
          await page.waitForSelector('.score');
          ok(await page.$$eval('.err', (e) => e.length) === 0 && !(await page.$('[data-a="review"]')), `${L} ${vid}: после повторения ошибок не осталось`);
          ok((await page.textContent('.score')).replace(/\s/g, ' ') === `${r.uR} из ${r.uA}`, `${L} ${vid}: счёт «с первого раза» не изменился`);
        }
        await page.click('.res [data-a="home"]');
        await page.waitForSelector('.hero');
      }
      await layoutOk(page, L + ' главная после чтения', w); await shot('5home-after', true);

      // окно глав и переход в главу
      await page.click(`[data-a="open"][data-ver="short"]`);
      await page.click('.bar [data-a="chapters"]');
      await layoutOk(page, L + ' окно глав', w); await shot('6chapters');
      const lastCh = await page.evaluate(() => { const D = window.__app.DATA, c = D.versions[0].chapters.slice(-2)[0]; return { id: c.id, title: D.chapters.find((x) => x.id === c.id).title }; });
      await page.click(`[data-a="goch"][data-ch="${lastCh.id}"]`);
      ok((await page.textContent('.ch-head h1')).trim() === lastCh.title, `${L}: из окна глав открывается глава «${lastCh.title}»`);
      // начать заново
      await page.click('.bar [data-a="home"]');
      await page.click('[data-a="res"][data-ver="short"]');
      await page.click('[data-a="reset"]');
      await layoutOk(page, L + ' окно «Начать заново»', w); await shot('7reset');
      await page.click('[data-a="reset-yes"]');
      const s0 = await page.evaluate(() => window.__app.stats(window.__app.DATA.versions[0]));
      ok(s0.uA === 0 && s0.read === (await page.$$eval('.feed .th', (e) => e.length)), `${L}: «Начать заново» стёр ответы, открыт первый кусок`);
      ok((await page.textContent('.ch-head h1')).trim() === 'Дурак', `${L}: после «Начать заново» — с начала романа`);
      ok(errs.length === 0, `${L}: без ошибок JS ${errs.slice(0, 3).join('; ')}`);
      await ctx.close();
    }
  }

  // ---------- место чтения переживает перезагрузку ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(url);
    await page.click('[data-a="open"][data-ver="full"]');
    // дочитать до первого вопроса главы первой
    await page.click('.bar [data-a="chapters"]');
    await page.click('[data-a="goch"][data-ch="G1"]');
    for (let i = 0; i < 3; i++) {
      const q = await page.$('.q:not(.done)');
      const m = await page.$('[data-a="more"]');
      if (q) await (await q.$('.opt')).click(); else if (m) await m.click(); else break;
    }
    const before = await page.evaluate(() => ({ rev: { ...window.__app.st('full').rev }, ans: { ...window.__app.st('full').ans }, ord: { ...window.__app.st('full').ord } }));
    const k = await page.$$eval('.feed .th', (e) => +e[Math.floor(e.length / 2)].dataset.k);
    await page.evaluate((x) => { document.getElementById('t' + x).scrollIntoView({ block: 'start' }); window.scrollBy(0, -80); }, k);
    await page.waitForTimeout(500);
    await page.reload();
    await page.waitForSelector('.feed');
    const after = await page.evaluate(() => ({ rev: window.__app.st('full').rev, ans: window.__app.st('full').ans, ord: window.__app.st('full').ord }));
    ok(JSON.stringify(after) === JSON.stringify(before), 'после перезагрузки: прочитанное, ответы и порядок вариантов на месте');
    ok((await page.textContent('.ch-head h1')).includes('Жизнь Веры Павловны'), 'после перезагрузки открыта та же глава');
    const top = await page.evaluate(() => { const b = document.querySelector('.bar').getBoundingClientRect().bottom + 8; const t = [...document.querySelectorAll('.th')].find((e) => e.getBoundingClientRect().bottom > b); return t ? +t.dataset.k : null; });
    ok(Math.abs(top - k) <= 1, `после перезагрузки — то же место чтения (тезис ${top}, было ${k})`);
    await page.screenshot({ path: path.join(WORK, 'reload-position.png') });
    // размер текста и тема сохраняются
    await page.click('.bar [data-a="settings"]');
    await page.click('[data-fs="2"]'); await page.click('[data-theme-set="dark"]');
    await page.reload();
    ok(await page.evaluate(() => document.documentElement.dataset.size === '2' && document.documentElement.dataset.theme === 'dark'), 'размер текста и тема сохраняются');
    await page.screenshot({ path: path.join(WORK, 'reload-big-dark.png') });
    await page.click('.bar [data-a="home"]');
    await page.reload();
    ok(await page.isVisible('.hero'), 'после перезагрузки на главной — главная');
    const tot = await page.evaluate(() => window.__app.DATA.versions.find((v) => v.id === 'full').total);
    ok(new RegExp(`Прочитано\\s\\d+\\sиз\\s${tot}`).test(await page.textContent('.ver[data-ver="full"]')), 'на карточке версии — сколько прочитано');
    ok(errs.length === 0, 'без ошибок JS ' + errs.join('; '));
    await ctx.close();
  }

  // ---------- самообновление ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const page = await ctx.newPage();
    put('2026-01-01·aaaaaaaa');
    await page.goto(url);
    await page.waitForTimeout(1800);
    ok(await page.evaluate(() => window.__app.on && window.__app.found === null), 'та же сборка — ничего не происходит');
    put('2026-01-02·bbbbbbbb');
    await page.evaluate(() => window.__app.check());
    await page.waitForFunction(() => window.__app && window.__app.build === '2026-01-02·bbbbbbbb', null, { timeout: 5000 }).catch(() => {});
    ok(await page.evaluate(() => window.__app.build) === '2026-01-02·bbbbbbbb', 'новая сборка, на главной — обновилось само');
    ok(!/[?&]v=/.test(page.url()), 'адрес после обновления чистый');
    await page.click('[data-a="open"][data-ver="mid"]');
    await page.click('[data-a="more"]').catch(() => {});
    const q = await page.$('.q:not(.done) .opt');
    if (q) await q.click();
    const rev0 = await page.evaluate(() => JSON.stringify(window.__app.st('mid')));
    put('2026-01-03·cccccccc');
    await page.evaluate(() => window.__app.check());
    await page.waitForTimeout(500);
    ok(await page.evaluate(() => window.__app.build) === '2026-01-02·bbbbbbbb', 'идёт чтение — не перезагрузилось');
    ok(await page.isVisible('#updbar'), 'показана плашка «Обновить»');
    await page.screenshot({ path: path.join(WORK, 'updbar.png') });
    await page.click('#updbar [data-upd="go"]');
    await page.waitForFunction(() => window.__app && window.__app.build === '2026-01-03·cccccccc', null, { timeout: 5000 }).catch(() => {});
    ok(await page.evaluate(() => window.__app.build) === '2026-01-03·cccccccc', 'кнопка «Обновить» — обновилось');
    await page.waitForSelector('.feed');
    ok(await page.evaluate(() => JSON.stringify(window.__app.st('mid'))) === rev0 && await page.evaluate(() => window.__app.ui.ver === 'mid'), 'после обновления — та же версия и то же место');
    await ctx.close();
  }

  // ---------- без интернета (service worker работает только на https или localhost) ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const page = await ctx.newPage();
    const lurl = url.replace('127.0.0.1', 'localhost');
    await page.goto(lurl);
    await page.evaluate(() => navigator.serviceWorker.register('sw.js'));
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForTimeout(500);
    await ctx.setOffline(true);
    await page.reload();
    ok(await page.isVisible('.hero h1'), 'без интернета приложение открывается');
    await page.click('[data-a="open"][data-ver="short"]');
    ok(await page.isVisible('.feed .th'), 'без интернета читается');
    await ctx.close();
  }

  // ---------- заставка ----------
  put('2026-01-01·aaaaaaaa');
  browser.newContext = newCtx;
  await require('./splash-check').run(browser, url, ok, WORK);

  await browser.close();
  server.close();
  console.log(fails ? `\nНе прошло: ${fails} (прошло ${passed})` : `\nВсё прошло (${passed} проверок). Скриншоты — в .work/check/`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
