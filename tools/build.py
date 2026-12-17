#!/usr/bin/env python3
"""Собирает index.html: каркас src/page.html + стили src/style.css + скрипт src/app.js + тексты из src/content/.

Метки в src/page.html:
  /*@CSS@*/   — src/style.css
  /*@DATA@*/  — const DATA = {...}: главы, три версии (тезисы и вопросы), вопросы к уроку
  /*@JS@*/    — src/splash.js (заставка) + src/app.js

Перед сборкой каждый файл версии проверяется (tools/content.py): формат, длина, порядок разделов,
дословность цитат. Число тезисов должно быть ровно 50 / 150 / 500.

Метка сборки берётся из прежнего index.html: если содержимое не изменилось,
tools/stamp.py оставит её прежней и приложения у читателей зря не перезагрузятся.

Запуск: python3 tools/build.py                — собрать index.html (потом python3 tools/stamp.py)
        python3 tools/build.py --draft        — собрать, даже если тезисов пока не столько, сколько нужно
        python3 tools/build.py --out=.work/x.html
        python3 tools/build.py --content=путь   — тексты из другой папки (для проверок)
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import content as C  # noqa: E402

SRC = ROOT / 'src'
META = re.compile(r'(<meta name="app-build" content=")([^"]*)(">)')
LIMIT_KB = 900

VERSIONS = [
    # id, файл, название, описание, сколько тезисов
    ('short', 'short.txt', 'Кратко', 'Весь сюжет коротко — чтобы понять, о чём роман.', 50),
    ('mid', 'mid.txt', 'Средне', 'Сюжет подробнее, главные мысли героев и автора.', 150),
    ('full', 'full.txt', 'Подробно', 'Подробный пересказ с цитатами из романа — к уроку и сочинению.', 500),
]

# заголовки частей: kicker — над заголовком, title — сам заголовок, short — в верхней строке при чтении
CH_VIEW = {
    'P1': ('I', 'Дурак', 'I. Дурак'),
    'P2': ('II', 'Первое следствие дурацкого дела', 'II. Первое следствие…'),
    'P3': ('III', 'Предисловие', 'III. Предисловие'),
    'G1': ('Глава первая', 'Жизнь Веры Павловны в родительском семействе', 'Глава первая'),
    'G2': ('Глава вторая', 'Первая любовь и законный брак', 'Глава вторая'),
    'G3': ('Глава третья', 'Замужество и вторая любовь', 'Глава третья'),
    'G4': ('Глава четвёртая', 'Второе замужество', 'Глава четвёртая'),
    'G5': ('Глава пятая', 'Новые лица и развязка', 'Глава пятая'),
    'G6': ('Глава шестая', 'Перемена декораций', 'Глава шестая'),
}

NB = ' '
SHORT_WORDS = r'(?:[вксуоияаВКСУОИЯА]|не|на|но|по|за|из|от|до|об|во|ко|со|ни|Не|На|Но|По|За|Из|От|До|Об|Во|Ко|Со|Ни)'


def typo(t: str) -> str:
    """Неразрывные пробелы: перед тире, после коротких слов и инициалов, между числом и словом."""
    t = re.sub(r' — ', NB + '— ', t)
    t = re.sub(r'(^|[\s«„({])(' + SHORT_WORDS + r') ', lambda m: m.group(1) + m.group(2) + NB, t)
    t = re.sub(r'(^|[\s«„({])(' + SHORT_WORDS + r') ', lambda m: m.group(1) + m.group(2) + NB, t)  # «и в доме»
    t = re.sub(r' (же|ли|бы|ль)(?=[\s,.!?;:…»])', NB + r'\1', t)
    t = re.sub(r'\b([А-ЯЁ]\.) (?=[А-ЯЁ])', r'\1' + NB, t)
    t = re.sub(r'(\d) (?=[а-яёА-ЯЁ%])', r'\1' + NB, t)
    return t


def fnv(s: str) -> str:
    h = 0x811c9dc5
    for b in s.encode('utf-8'):
        h ^= b
        h = (h * 0x01000193) & 0xffffffff
    return f'{h:08x}'


def minutes(chars: int, nq: int) -> str:
    m = chars / 1000 + nq * 0.3          # ≈ 1000 знаков в минуту и полминуты на вопрос
    if m < 55:
        return f'≈{NB}{max(5, int(round(m / 5) * 5))}{NB}мин'
    h, mm = divmod(int(round(m / 10) * 10), 60)
    return f'≈{NB}{h}{NB}ч' + (f' {mm}{NB}мин' if mm else '')


def content_dir() -> Path:
    arg = [a.split('=', 1)[1] for a in sys.argv[1:] if a.startswith('--content=')]
    return Path(arg[0]).resolve() if arg else SRC / 'content'


def rel(path: Path) -> str:
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return str(path)


def load_version(vid, fname, title, desc, need, draft):
    path = content_dir() / fname
    if not path.exists():
        if draft:
            return None, []
        return None, [f'нет файла {rel(path)}']
    theses, qs, errs, _w = C.check_file(str(path), None if draft else need, quiet=True)
    problems = [f'{rel(path)}: {w}: {m}' for w, m in errs]
    chapters, order = {}, []
    for i, t in enumerate(theses):
        ch = C.chapter_of(t.secs[0]) if t.secs else None
        if ch is None:
            continue
        if ch not in chapters:
            chapters[ch] = {'id': ch, 'start': i, 'theses': [], 'qs': []}
            order.append(ch)
        chapters[ch]['theses'].append(typo(t.text))
    seen = set()
    for q in qs:
        if q.after == 0:
            continue
        ch = C.chapter_of(theses[q.after - 1].secs[0])
        c = chapters[ch]
        qid = fnv(vid + '|' + q.text)
        while qid in seen:
            qid = fnv(qid + '+')
        seen.add(qid)
        c['qs'].append({'id': qid, 'kind': q.kind, 'after': q.after - c['start'], 'text': typo(q.text),
                        'opts': [typo(o) for o in q.opts], 'why': typo(q.why)})
    # части должны идти по порядку романа
    ids = list(C.CHAPTERS)
    if order != sorted(order, key=ids.index):
        problems.append(f'{fname}: части романа идут не по порядку: {order}')
    if not draft and order != ids:
        problems.append(f'{fname}: должны быть все части романа {ids}, а есть {order}')
    chars = sum(len(re.sub(r'[{}]', '', t.text)) for t in theses)
    ver = {'id': vid, 'name': title, 'desc': desc, 'total': len(theses), 'time': minutes(chars, len(qs)),
           'chapters': [chapters[c] for c in order]}
    return ver, problems


def main() -> int:
    draft = '--draft' in sys.argv
    problems = []
    versions = []
    for v in VERSIONS:
        ver, pr = load_version(*v, draft)
        problems += pr
        if ver:
            versions.append(ver)
    disc_path = content_dir() / 'discuss.txt'
    discuss = {}
    if disc_path.exists():
        d, errs = C.parse_discuss(str(disc_path))
        problems += [f'discuss.txt: стр. {n}: {m}' for n, m in errs]
        discuss = {k: [typo(x) for x in v] for k, v in d.items()}
    elif not draft:
        problems.append('нет файла src/content/discuss.txt')
    splash = []
    sp_path = content_dir() / 'splash.txt'
    if sp_path.exists():
        sc, errs = C.parse_splash(str(sp_path))
        problems += [f'splash.txt: стр. {n}: {m}' for n, m in errs]
        splash = [{'kicker': x['kicker'], 'text': typo(x['text'])} for x in sc]
    elif not draft:
        problems.append('нет файла src/content/splash.txt')
    if problems:
        print('Сборка остановлена — исправьте тексты:')
        for p in problems[:60]:
            print('  ' + p)
        if len(problems) > 60:
            print(f'  … и ещё {len(problems) - 60}')
        return 2

    chapters = [{'id': k, 'kicker': CH_VIEW[k][0], 'title': CH_VIEW[k][1], 'short': CH_VIEW[k][2]} for k in C.CHAPTERS]
    data = {'chapters': chapters, 'versions': versions, 'discuss': discuss, 'splash': splash}
    js_data = 'const DATA = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + ';'

    page = (SRC / 'page.html').read_text(encoding='utf-8')
    css = (SRC / 'style.css').read_text(encoding='utf-8').rstrip()
    js = (SRC / 'splash.js').read_text(encoding='utf-8').rstrip() + '\n\n' + (SRC / 'app.js').read_text(encoding='utf-8').rstrip()
    if '</script' in js.lower():
        print('В скрипте есть «</script» — так страницу собирать нельзя')
        return 2
    for mark in ('/*@CSS@*/', '/*@DATA@*/', '/*@JS@*/'):
        if page.count(mark) != 1:
            print(f'В src/page.html должна быть ровно одна метка {mark}')
            return 2
    out = page.replace('/*@CSS@*/', css).replace('/*@DATA@*/', js_data).replace('/*@JS@*/', js)

    target = ROOT / 'index.html'
    out_arg = [a.split('=', 1)[1] for a in sys.argv[1:] if a.startswith('--out=')]
    if out_arg:
        target = ROOT / out_arg[0]
        target.parent.mkdir(parents=True, exist_ok=True)
    elif target.exists():
        old = META.search(target.read_text(encoding='utf-8'))
        if old:
            out = META.sub(lambda m: m.group(1) + old.group(2) + m.group(3), out, count=1)
    target.write_text(out, encoding='utf-8')
    kb = len(out.encode('utf-8')) / 1024
    info = ', '.join(f'{v["name"].lower()} {v["total"]}' for v in versions)
    print(f'{target.relative_to(ROOT)}: {kb:.0f} КБ ({info})')
    if kb > LIMIT_KB:
        print(f'Больше {LIMIT_KB} КБ — проверьте, что попало в сборку')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
