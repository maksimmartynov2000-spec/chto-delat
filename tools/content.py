#!/usr/bin/env python3
"""Разбор и проверка файлов с тезисами и вопросами (формат — docs/content.md).

  python3 tools/content.py check ФАЙЛ [--expect N]   — проверить один файл (версию или кусок версии)
  python3 tools/content.py stats ФАЙЛ                — сколько тезисов и вопросов по главам и разделам

Ошибки (ERR) делают проверку неуспешной, замечания (WARN) — просто подсказки.
Модуль используют tools/build.py и tests/content.py.
"""
import os, re, sys, unicodedata
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source')

# Части романа по порядку: id → заголовок (как в романе)
CHAPTERS = OrderedDict([
    ('P1', 'I. Дурак'),
    ('P2', 'II. Первое следствие дурацкого дела'),
    ('P3', 'III. Предисловие'),
    ('G1', 'Глава первая. Жизнь Веры Павловны в родительском семействе'),
    ('G2', 'Глава вторая. Первая любовь и законный брак'),
    ('G3', 'Глава третья. Замужество и вторая любовь'),
    ('G4', 'Глава четвёртая. Второе замужество'),
    ('G5', 'Глава пятая. Новые лица и развязка'),
    ('G6', 'Глава шестая. Перемена декораций'),
])

MAX_THESIS = 450      # знаков — больше нельзя
SOFT_THESIS = 380     # больше — замечание
MAX_Q, MAX_OPT, MAX_WHY = 200, 110, 320


# ---------- источник ----------
_sections = None
_norm_cache = {}


def sections():
    """OrderedDict id → (заголовок, порядковый номер)."""
    global _sections
    if _sections is None:
        _sections = OrderedDict()
        with open(os.path.join(SRC, 'index.tsv'), encoding='utf-8') as f:
            next(f)
            for i, line in enumerate(f):
                sid, title, _n = line.rstrip('\n').split('\t')
                _sections[sid] = (title, i)
    return _sections


def source_text(sid):
    with open(os.path.join(SRC, 'text', sid + '.txt'), encoding='utf-8') as f:
        return f.read()


def norm(s):
    """Только слова: строчные буквы и цифры через один пробел; ё = е, без знаков ударения."""
    s = unicodedata.normalize('NFC', s).replace('\u0301', '').replace('\u0300', '')  # знаки ударения
    s = s.lower().replace('ё', 'е')
    s = re.sub(r'[^0-9a-zа-я]+', ' ', s)
    return ' ' + s.strip() + ' '


def norm_source(sid):
    if sid not in _norm_cache:
        _norm_cache[sid] = norm(source_text(sid))
    return _norm_cache[sid]


def chapter_of(sid):
    return sid.split('_')[0]


def parse_ref(ref):
    """'G2_XIV' или 'G2_XIV-XVI' → список id разделов по порядку; None, если не так."""
    secs = sections()
    if ref in secs:
        return [ref]
    m = re.match(r'^(G\d)_([IVXLC]+)-([IVXLC]+)$', ref)
    if not m:
        return None
    a, b = f'{m.group(1)}_{m.group(2)}', f'{m.group(1)}_{m.group(3)}'
    if a not in secs or b not in secs or secs[a][1] > secs[b][1]:
        return None
    ids = list(secs)
    return ids[secs[a][1]:secs[b][1] + 1]


# ---------- разбор ----------
class Item:
    def __init__(self, **kw):
        self.__dict__.update(kw)


def parse(path):
    """→ (тезисы, вопросы, ошибки). Тезис: ref, secs, text, line. Вопрос: kind ('u'|'n'), text, opts (верный первым), why, after (сколько тезисов до него), line."""
    theses, questions, errs = [], [], []
    q = None

    def close_q():
        nonlocal q
        if q is None:
            return
        if q.right is None:
            errs.append((q.line, 'у вопроса нет верного варианта (+)'))
        if len(q.wrong) != 3:
            errs.append((q.line, f'неверных вариантов должно быть 3, а их {len(q.wrong)}'))
        if not q.why:
            errs.append((q.line, 'нет пояснения (=)'))
        q.opts = ([q.right] if q.right else []) + q.wrong
        questions.append(q)
        q = None

    with open(path, encoding='utf-8') as f:
        lines = f.read().split('\n')
    for n, raw in enumerate(lines, 1):
        s = raw.strip()
        if not s or s.startswith('#'):
            continue
        if s.startswith('['):
            close_q()
            m = re.match(r'^\[([^\]]+)\]\s*(.+)$', s)
            if not m:
                errs.append((n, 'тезис: ожидается «[РАЗДЕЛ] текст»'))
                continue
            secs = parse_ref(m.group(1))
            if not secs:
                errs.append((n, f'нет такого раздела: [{m.group(1)}]'))
                secs = []
            theses.append(Item(ref=m.group(1), secs=secs, text=m.group(2).strip(), line=n))
        elif s.startswith('?'):
            close_q()
            kind = 'n' if s.startswith('?>') else 'u'
            text = s[2:].strip() if kind == 'n' else s[1:].strip()
            q = Item(kind=kind, text=text, right=None, wrong=[], why='', after=len(theses), line=n)
        elif s[0] in '+-=':
            if q is None:
                errs.append((n, f'строка «{s[0]}» вне вопроса'))
                continue
            val = s[1:].strip()
            if s[0] == '+':
                if q.right is not None:
                    errs.append((n, 'второй верный вариант'))
                if q.wrong:
                    errs.append((n, 'верный вариант должен идти первым'))
                q.right = val
            elif s[0] == '-':
                q.wrong.append(val)
            else:
                q.why = (q.why + ' ' + val).strip()
        else:
            errs.append((n, 'непонятная строка: ' + s[:60]))
    close_q()
    return theses, questions, errs


def parse_discuss(path):
    """Вопросы к уроку: '## G1' и строки '* вопрос'. → (OrderedDict глава → [вопросы], ошибки)."""
    out, errs, cur = OrderedDict(), [], None
    with open(path, encoding='utf-8') as f:
        for n, raw in enumerate(f.read().split('\n'), 1):
            s = raw.strip()
            if not s or (s.startswith('#') and not s.startswith('##')):
                continue
            if s.startswith('##'):
                cur = s[2:].strip()
                if cur not in CHAPTERS:
                    errs.append((n, 'нет такой части: ' + cur))
                out.setdefault(cur, [])
            elif s.startswith('*'):
                if cur is None:
                    errs.append((n, 'вопрос до заголовка ##'))
                    continue
                out[cur].append(s[1:].strip())
            else:
                errs.append((n, 'непонятная строка: ' + s[:60]))
    return out, errs


# ---------- проверки текста ----------
ABBR = re.compile(r'\b(?:т\. ?е|т\. ?п|т\. ?д|т\. ?к|др|г|гг|в|вв|см|ср|им|ул|с|стр|руб|коп|ок|напр|св)\.', re.I)
INITIAL = re.compile(r'\b[А-ЯЁA-Z]\.')


def quotes(text):
    return re.findall(r'\{([^{}]*)\}', text)


def sentence_count(text):
    t = re.sub(r'\{[^{}]*\}', 'Ц', text)          # цитата — часть предложения
    t = re.sub(r'«[^«»]*»', 'Ц', t)                # и короткие слова в кавычках тоже
    t = ABBR.sub('Ц', t)
    t = INITIAL.sub('Ц', t)
    parts = re.findall(r'[.!?…]+(?=\s|$)', t)
    return max(1, len(parts))


# Имена — как в романе (у Чернышевского разговорные формы отчеств)
NAMES_BAD = [('Алексеевн', 'Алексевн'), ('Константинович', 'Константиныч'), ('Екатерина Васильевна', 'Катерина Васильевна'),
             ('Екатерины Васильевны', 'Катерины Васильевны'), ('Екатерине Васильевне', 'Катерине Васильевне'),
             ('Екатериной Васильевной', 'Катериной Васильевной'), ('Бомонт', 'Бьюмонт')]
NAMES_WARN = [('Сергеевич', 'Сергеич'), ('Матвеевич', 'Матвеич'), ('Яковлевич', 'Яковлич')]


def check_text(where, text, errs, warns, kind='тезис'):
    for bad, good in NAMES_BAD:
        if bad in text:
            errs.append((where, f'{kind}: «{bad}» — в романе «{good}»'))
    for bad, good in NAMES_WARN:
        if bad in text:
            warns.append((where, f'{kind}: «{bad}» — в романе обычно «{good}»'))
    if '\u0301' in text or '\u0300' in text:
        errs.append((where, f'{kind}: знак ударения — убрать'))
    if re.search(r'[а-яёА-ЯЁ][a-zA-Z]|[a-zA-Z][а-яёА-ЯЁ]', text):
        errs.append((where, f'{kind}: латинская буква внутри русского слова'))
    if re.search(r'\s-\s|--', text):
        errs.append((where, f'{kind}: дефис вместо тире «—»'))
    if '"' in text:
        errs.append((where, f'{kind}: прямые кавычки " — нужны «ёлочки»'))
    depth, bad = 0, False
    for ch in text:
        depth += (ch == '{') - (ch == '}')
        bad = bad or depth < 0 or depth > 1
    if bad or depth:
        errs.append((where, f'{kind}: непарные или вложенные фигурные скобки'))
    if kind != 'тезис' and '{' in text:
        errs.append((where, f'{kind}: цитаты в фигурных скобках — только в тезисах'))
    if text.count('«') != text.count('»'):
        errs.append((where, f'{kind}: непарные «ёлочки»'))
    if re.search(r'\s[,.;:!?]', text.replace(' …', '…')):
        warns.append((where, f'{kind}: пробел перед знаком препинания'))
    if '  ' in text:
        warns.append((where, f'{kind}: двойной пробел'))


def find_quote(frag, secs):
    """Где нашлась цитата: 'here' — в разделах тезиса (±1 соседний), 'elsewhere' — в другом месте романа, None — нигде."""
    nf = norm(frag)
    if len(nf.split()) < 2:
        return 'short'
    ids = list(sections())
    near = set()
    for sid in secs:
        i = ids.index(sid)
        near.update(ids[max(0, i - 1):i + 2])
    for sid in near:
        if nf in norm_source(sid):
            return 'here'
    for sid in ids:
        if nf in norm_source(sid):
            return 'elsewhere:' + sid
    return None


def check_quotes(where, text, secs, errs, warns):
    for qt in quotes(text):
        if not qt.strip():
            errs.append((where, 'пустая цитата {}'))
            continue
        for frag in re.split(r'…|\.\.\.', qt):
            if not norm(frag).strip():
                continue
            r = find_quote(frag, secs)
            if r is None:
                errs.append((where, 'цитаты нет в тексте романа: {' + frag.strip()[:70] + '}'))
            elif r == 'short':
                warns.append((where, 'слишком короткий кусок цитаты: {' + frag.strip() + '}'))
            elif r.startswith('elsewhere'):
                warns.append((where, f'цитата найдена не в разделе тезиса, а в {r.split(":")[1]}: {{' + frag.strip()[:50] + '}'))


STOP = set('''и в во не на но по за из от до об о у к с со же ли бы что как так это его её ее их он она они оно мы вы я ты
был была было были быть то а да или для при без над под про через чтобы который которая которое которые свой своя своё
свои себя себе ему ей им ним ней нему них тот та те этот эта эти весь вся всё все уже ещё еще очень только даже потом
тогда когда если чем там тут где куда почему зачем какой какая какое какие кто кого кому чего'''.split())
LEAK = 0.6           # доля слов верного варианта, которые есть в тезисе текущего куска, — замечание


def stems(text):
    """Грубые основы значимых слов: первые 5 букв."""
    return {w[:5] for w in norm(text).split() if len(w) > 2 and w not in STOP}


def leak(q, chunk):
    """Тезис текущего куска, на который по словам похож верный вариант: (доля, тезис) или None."""
    so = stems(q.opts[0]) if q.opts else set()
    best = None
    for t in chunk:
        common = so & stems(t.text)
        r = len(common) / len(so) if so else 0
        if len(common) >= min(2, len(so)) and r >= LEAK and (best is None or r > best[0]):
            best = (r, t)
    return best


SPLASH_N = 6


def parse_splash(path):
    """Заставка: строки «[РАЗДЕЛ] надпись | тезис». → (сцены, ошибки [(стр., текст)])."""
    scenes, errs = [], []
    with open(path, encoding='utf-8') as f:
        for n, line in enumerate(f, 1):
            line = line.rstrip('\n')
            if not line.strip() or line.startswith('#'):
                continue
            m = re.match(r'^\[([^\]]+)\]\s*([^|]+?)\s*\|\s*(.+)$', line)
            if not m:
                errs.append((n, 'не по формату «[РАЗДЕЛ] надпись | тезис»'))
                continue
            ref, kicker, text = m.groups()
            secs = parse_ref(ref)
            if not secs:
                errs.append((n, f'нет такого раздела романа: [{ref}]'))
                continue
            e, w = [], []
            check_text(n, text, e, w)
            check_quotes(n, text, secs, e, w)
            errs += e + [x for x in w if 'не в разделе' in x[1] or 'короткий' in x[1]]
            if len(re.sub(r'[{}]', '', text)) > 180:
                errs.append((n, 'тезис заставки длиннее 180 знаков — не поместится'))
            if sentence_count(text) > 3:
                errs.append((n, 'тезис заставки — 1–3 предложения'))
            scenes.append({'ref': ref, 'kicker': kicker, 'text': text})
    if len(scenes) != SPLASH_N:
        errs.append((0, f'сцен должно быть {SPLASH_N}, а их {len(scenes)}'))
    return scenes, errs


def check_file(path, expect=None, quiet=False):
    theses, qs, errs = parse(path)
    warns = []
    secs = sections()
    # тезисы
    prev = -1
    for i, t in enumerate(theses, 1):
        w = f'стр. {t.line}, тезис {i}'
        if t.secs:
            o = secs[t.secs[0]][1]
            if o < prev:
                errs.append((w, f'раздел [{t.ref}] идёт раньше предыдущего — порядок романа нарушен'))
            prev = max(prev, o)
        L = len(re.sub(r'[{}]', '', t.text))
        if L > MAX_THESIS:
            errs.append((w, f'тезис длиннее {MAX_THESIS} знаков ({L})'))
        elif L > SOFT_THESIS:
            warns.append((w, f'длинный тезис ({L} знаков)'))
        sc = sentence_count(t.text)
        if sc > 3:
            errs.append((w, f'в тезисе {sc} предложения (можно 1–3)'))
        check_text(w, t.text, errs, warns)
        check_quotes(w, t.text, t.secs, errs, warns)
    # вопросы
    last_after, prev_after = -10, 0
    for k, q in enumerate(qs, 1):
        w = f'стр. {q.line}, вопрос {k}'
        if not q.text.endswith('?'):
            errs.append((w, 'вопрос должен заканчиваться знаком «?»'))
        if len(q.text) > MAX_Q:
            errs.append((w, f'вопрос длиннее {MAX_Q} знаков'))
        for o in q.opts:
            if len(o) > MAX_OPT:
                errs.append((w, f'вариант длиннее {MAX_OPT} знаков: {o[:40]}…'))
            check_text(w, o, errs, warns, 'вариант')
        if len(q.why) > MAX_WHY:
            errs.append((w, f'пояснение длиннее {MAX_WHY} знаков'))
        normed = [norm(o) for o in q.opts]
        if len(set(normed)) != len(normed):
            errs.append((w, 'одинаковые варианты'))
        check_text(w, q.text, errs, warns, 'вопрос')
        check_text(w, q.why, errs, warns, 'пояснение')
        if q.after - last_after < 2:
            errs.append((w, 'между вопросами должно быть хотя бы 2 тезиса'))
        if q.after == 0:
            errs.append((w, 'вопрос до первого тезиса'))
        last_after = q.after
        if q.kind == 'u':
            hit = leak(q, theses[prev_after:q.after])
            if hit:
                warns.append((w, f'верный вариант похож на тезис этого же куска (стр. {hit[1].line}) — '
                                 'ответ, возможно, виден прямо над вопросом'))
        prev_after = q.after
        lens = [len(o) for o in q.opts]
        if q.opts and lens[0] > 1.8 * max(lens[1:] or [1]) and lens[0] > 30:
            warns.append((w, 'верный вариант заметно длиннее неверных — угадывается по длине'))
    if expect is not None and len(theses) != expect:
        errs.append(('файл', f'тезисов {len(theses)}, а нужно ровно {expect}'))
    if not quiet:
        nu = sum(q.kind == 'u' for q in qs)
        print(f'{os.path.relpath(path, ROOT)}: тезисов {len(theses)}, вопросов {len(qs)} (на понимание {nu}, «что дальше?» {len(qs) - nu})')
        for w, m in errs:
            print(f'  ERR  {w}: {m}')
        for w, m in warns:
            print(f'  WARN {w}: {m}')
        print('  ошибок нет' if not errs else f'  ошибок: {len(errs)}')
    return theses, qs, errs, warns


def stats(path):
    theses, qs, _ = parse(path)
    by_ch, by_sec = OrderedDict(), OrderedDict()
    for t in theses:
        if not t.secs:
            continue
        by_ch.setdefault(chapter_of(t.secs[0]), [0, 0])[0] += 1
        by_sec[t.ref] = by_sec.get(t.ref, 0) + 1
    for q in qs:
        if q.after and theses[q.after - 1].secs:
            by_ch.setdefault(chapter_of(theses[q.after - 1].secs[0]), [0, 0])[1] += 1
    for ch, (nt, nq) in by_ch.items():
        print(f'{ch}: тезисов {nt}, вопросов {nq}')
    print('по разделам:', ', '.join(f'{k} {v}' for k, v in by_sec.items()))


if __name__ == '__main__':
    if len(sys.argv) < 3 or sys.argv[1] not in ('check', 'stats'):
        print(__doc__)
        sys.exit(2)
    if sys.argv[1] == 'stats':
        stats(sys.argv[2])
        sys.exit(0)
    exp = None
    if '--expect' in sys.argv:
        exp = int(sys.argv[sys.argv.index('--expect') + 1])
    _, _, e, _ = check_file(sys.argv[2], exp)
    sys.exit(1 if e else 0)
