// Проверка заставки (src/splash.js). Вызывается из tools/check.js; можно и отдельно: node tools/splash-check.js
// Кадры: все 6 сцен (последний кадр, «уменьшение движения») на iPhone 15, маленьком iPhone, iPhone боком, iPad Pro 11 в обеих ориентациях,
// светлая и тёмная тема — в .work/check/splash-*.png. Ещё: время (касание до 5 с не работает, подсказка с 5 с, касание закрывает,
// без касания — 10 с), сцена не повторяется, без заставки при ?v= и в проверках, кадры анимации в середине.
const path = require('path');

const DEV = [
  ['iphone15', 393, 852], ['iphone-se', 375, 667], ['iphone-se1', 320, 568], ['android-small', 360, 640], ['iphone15-land', 852, 393], ['ipadpro11', 834, 1194], ['ipadpro11-land', 1194, 834],
];

async function run(browser, url, ok, WORK) {
  // ---------- последний кадр каждой сцены: вид и композиция ----------
  for (const [name, w, h] of DEV) {
    for (const scheme of ['light', 'dark']) {
      if (scheme === 'dark' && name !== 'iphone15' && name !== 'ipadpro11') continue;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: 'reduce', hasTouch: true, deviceScaleFactor: name.startsWith('iphone15') && scheme === 'light' ? 2 : 1 });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(String(e)));
      for (let k = 1; k <= 6; k++) {
        await page.goto(url + '?scene=' + k);
        await page.waitForSelector('#splash');
        const L = `заставка ${name} ${scheme} сцена ${k}`;
        const m = await page.evaluate(() => {
          const sp = document.getElementById('splash'), r = (s) => sp.querySelector(s).getBoundingClientRect();
          const cs = (s) => getComputedStyle(sp.querySelector(s));
          const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
          const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
          const bg = getComputedStyle(sp).backgroundColor;
          const page = r('.sp-page'), art = r('.sp-art'), th = r('.sp-thesis'), title = r('.sp-title'), sub = r('.sp-sub'), hint = r('.sp-hint'), spr = sp.getBoundingClientRect();
          const strokes = [...sp.querySelectorAll('.sp-s')].every((p) => parseFloat(getComputedStyle(p).strokeDashoffset) === 0);
          const shown = [...sp.querySelectorAll('.sp-w, .sp-f, .sp-title, .sp-sub')].every((x) => getComputedStyle(x).opacity === '1');
          const lh = parseFloat(cs('.sp-title').fontSize) * 1.4;
          return {
            scene: sp.dataset.scene, bg, vw: innerWidth, vh: innerHeight, spr: [spr.top, spr.bottom, spr.left, spr.right],
            page: [page.top, page.bottom], art: [art.left, art.right, art.top, art.bottom, art.width, art.height], th: [th.top, th.bottom], thx: th.left,
            title: [title.top, title.height, title.left, title.right], lh, sub: [sub.bottom, parseFloat(cs('.sp-sub').fontSize), con(cs('.sp-sub').color, bg)],
            kick: [parseFloat(cs('.sp-kicker').fontSize), con(cs('.sp-kicker').color, bg)], thesisFs: parseFloat(cs('.sp-thesis').fontSize),
            hint: [hint.top], strokes, shown, scrollW: document.documentElement.scrollWidth,
          };
        });
        ok(m.scene === String(k), `${L}: ?scene=${k} показывает свою сцену`);
        ok(m.strokes && m.shown, `${L}: «уменьшение движения» — сразу последний кадр`);
        ok(m.spr[0] <= 0 && m.spr[1] >= m.vh && m.spr[2] <= 0 && m.spr[3] >= m.vw, `${L}: фон до краёв и до низа экрана`);
        ok(m.title[1] < m.lh, `${L}: название в одну строку`);
        ok(m.title[2] >= 0 && m.title[3] <= m.vw, `${L}: название помещается по ширине`);
        ok(m.sub[1] >= 13 && m.sub[2] >= 4.5, `${L}: подпись не мельче 13 px и читаемая (${m.sub[1]} px, контраст ${m.sub[2].toFixed(1)})`);
        ok(m.kick[0] >= 13 && m.kick[1] >= 4.5, `${L}: надпись над рисунком читаемая`);
        const mid = (m.page[0] + m.page[1]) / 2, room = m.hint[0];
        ok(Math.abs(mid - room / 2) <= m.vh * 0.08, `${L}: сцена по центру по вертикали (центр ${Math.round(mid)} из ${Math.round(room)})`);
        ok(m.page[0] >= 0 && m.page[1] <= m.hint[0], `${L}: всё помещается и не заходит на подсказку`);
        const land = m.vw > m.vh;
        ok(land ? m.art[5] >= m.vh * 0.28 : m.vh < 700 ? m.art[5] >= m.vh * 0.22 : m.art[4] >= Math.min(m.vw - 48, 480) * 0.95, `${L}: рисунок крупный (${Math.round(m.art[4])}×${Math.round(m.art[5])})`);
        ok(m.art[3] <= m.th[0] + 1 || m.art[1] <= m.thx + 1, `${L}: рисунок не наезжает на тезис`);
        ok(m.scrollW <= m.vw, `${L}: нет прокрутки вбок`);
        await page.screenshot({ path: path.join(WORK, `splash-${name}-${scheme}-${k}.png`) });
      }
      ok(!errs.length, `заставка ${name} ${scheme}: без ошибок в скрипте ${errs.join('; ')}`);
      await ctx.close();
    }
  }

  // ---------- время: касание, подсказка, автозакрытие ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForSelector('#splash');
    ok(await page.evaluate(() => window.appBusy()), 'заставка: пока она открыта, самообновление ждёт');
    await page.waitForTimeout(1500);
    for (const [ms, nm] of [[1500, 'середина рисунка'], [3000, 'тезис проявляется']]) {
      if (ms > 1500) await page.waitForTimeout(ms - 1500);
      await page.screenshot({ path: path.join(WORK, `splash-anim-${nm.replace(/ /g, '-')}.png`) });
    }
    await page.mouse.click(196, 420);
    ok(await page.isVisible('#splash'), 'заставка: касание до 5-й секунды ничего не делает');
    ok(!(await page.evaluate(() => document.getElementById('splash').classList.contains('ready'))), 'заставка: до 5-й секунды подсказки нет');
    await page.waitForTimeout(1200); // ~4,4 с
    ok(!(await page.evaluate(() => getComputedStyle(document.querySelector('.sp-hint')).visibility === 'visible')), 'заставка: на 4-й секунде подсказки ещё нет');
    await page.mouse.click(196, 420);
    ok(await page.isVisible('#splash'), 'заставка: касание на 4-й секунде тоже ничего не делает');
    await page.waitForFunction(() => document.getElementById('splash').classList.contains('ready'), null, { timeout: 3000 });
    await page.waitForTimeout(1000);
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('.sp-hint')).opacity === '1'), 'заставка: после 5-й секунды внизу «Коснитесь, чтобы начать»');
    await page.screenshot({ path: path.join(WORK, 'splash-hint.png') });
    await page.mouse.click(196, 420);
    await page.waitForTimeout(450);
    ok(!(await page.$('#splash')), 'заставка: касание после подсказки сразу открывает приложение');
    ok(await page.isVisible('.hero h1') && !(await page.evaluate(() => window.__splash.on())), 'заставка: под ней — главная приложения');
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 834, height: 1194 } });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForTimeout(9300);
    ok(await page.isVisible('#splash'), 'заставка: на 9-й секунде ещё открыта');
    await page.waitForTimeout(1300);
    ok(!(await page.$('#splash')), 'заставка: без касания закрывается сама через 10 секунд');
    // сцена не повторяется два запуска подряд
    const seen = [];
    for (let i = 0; i < 10; i++) { await page.goto(url); seen.push(await page.evaluate(() => document.getElementById('splash').dataset.scene)); }
    ok(seen.every((s, i) => !i || s !== seen[i - 1]), `заставка: сцена не повторяется подряд (${seen.join(' ')})`);
    ok(new Set(seen).size >= 3, 'заставка: сцены меняются');
    await page.goto(url + '?v=2026-01-01');
    ok(!(await page.$('#splash')), 'заставка: после самообновления (?v=) её нет — читатель возвращается к чтению');
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForTimeout(600);
    await page.mouse.click(196, 420);
    ok(await page.isVisible('#splash'), 'заставка, «уменьшение движения»: касание до 5-й секунды тоже ничего не делает');
    await page.waitForFunction(() => document.getElementById('splash').classList.contains('ready'), null, { timeout: 6000 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    ok(!(await page.$('#splash')), 'заставка: Enter после подсказки тоже открывает приложение');
    await ctx.close();
  }
}

module.exports = { run };

if (require.main === module) {
  // отдельный запуск: свой сервер, как в check.js
  const { chromium } = require('playwright');
  const http = require('http');
  const fs = require('fs');
  const ROOT = path.resolve(__dirname, '..');
  const WORK = path.join(ROOT, '.work', 'check');
  fs.mkdirSync(WORK, { recursive: true });
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/(name="app-build" content=")[^"]*/, '$1dev');
  const server = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    if (p === '/' || p === '/index.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); return; }
    const f = path.join(ROOT, p);
    if (fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200); res.end(fs.readFileSync(f)); } else { res.writeHead(404); res.end(); }
  });
  let fails = 0, passed = 0;
  const ok = (c, what) => { if (!c) { console.log('  ✗ ' + what); fails++; } else passed++; return c; };
  (async () => {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const browser = await chromium.launch();
    await run(browser, `http://127.0.0.1:${server.address().port}/`, ok, WORK);
    await browser.close();
    server.close();
    console.log(fails ? `\nНе прошло: ${fails} (прошло ${passed})` : `\nЗаставка: всё прошло (${passed} проверок). Кадры — .work/check/splash-*.png`);
    process.exit(fails ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
