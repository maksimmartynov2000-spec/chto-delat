#!/usr/bin/env python3
"""Скачивает текст романа «Что делать?» с ru.wikisource.org и раскладывает по разделам в source/.

Источник на Викитеке: «Что делать? (Чернышевский)», текст по изданию
«Литературные памятники» (Л.: Наука, 1975), общественное достояние.

  python3 tools/fetch_source.py          — скачать и записать source/text/*.txt и source/index.tsv
  python3 tools/fetch_source.py --check  — скачать и сравнить с тем, что лежит в source/ (ничего не пишет)

Раздел — файл source/text/<ID>.txt. ID: P1, P2, P3 — три части перед первой главой
(«Дурак», «Первое следствие дурацкого дела», «Предисловие»); G<глава>_<номер раздела> — например G2_XIV; G6 — «Перемена декораций».
"""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'source')
UA = 'ChtoDelatReader/1.0 (educational retelling; generic client)'
BASE = 'Что делать? (Чернышевский)'
PARTS = [('P1', 'I'), ('P2', 'II'), ('P3', 'III')] + [(f'G{i}', f'Глава {i}') for i in range(1, 7)]


def get(url, tries=8):
    delay = 5
    for _ in range(tries):
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Encoding': 'identity'})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode('utf-8')
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500:
                ra = e.headers.get('Retry-After')
                w = int(ra) + 2 if ra and ra.isdigit() else delay
                print(f'  [{e.code}] жду {w} с', file=sys.stderr)
                time.sleep(w)
                delay = min(delay * 2, 90)
                continue
            raise
    raise SystemExit('не удалось скачать: ' + url)


def raw(title):
    return get('https://ru.wikisource.org/w/index.php?' + urllib.parse.urlencode({'title': title, 'action': 'raw'}))


def clean(t):
    t = re.sub(r'<ref[^>]*/>', '', t)
    t = re.sub(r'<ref[^>]*>.*?</ref>', '', t, flags=re.S)
    t = re.sub(r'\{\{Отексте.*?\n\}\}', '', t, flags=re.S)
    t = re.sub(r'<section[^>]*/>', '', t)
    t = re.sub(r'</?div[^>]*>', '', t)
    t = re.sub(r'</?(center|small|big|span|poem|i|b|sup|sub)[^>]*>', '', t)
    t = re.sub(r'<br\s*/?>', '\n', t)
    # шаблоны, внутри которых текст романа, — оставить текст: иностранные фразы, стихи и песни, подписи и даты писем
    for _ in range(3):  # шаблоны бывают вложенными
        t = re.sub(r'\{\{lang(?:-[a-z]+|\|[a-z]+)\|([^{}]*)\}\}', r'\1', t, flags=re.I)
        t = re.sub(r'\{\{poemx1\|([^{}|]*)\|([^{}|]*)(?:\|([^{}|]*))?\}\}', lambda m: '\n'.join(x.strip('\n') for x in m.groups() if x and x.strip()), t, flags=re.I)
        t = re.sub(r'\{\{(?:выступ|indent|Вставка|razr|разрядка|sc|smaller|larger|nobr|nowrap|right|left|center)\|(?:\d+(?:em)?\|)?([^{}]*)\}\}', r'\1', t, flags=re.I)
    for _ in range(3):
        t = re.sub(r'\{\{[^{}]*\}\}', '', t)
    t = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]*)\]\]', r'\1', t)
    t = re.sub(r"'''?", '', t)
    t = t.replace('&nbsp;', ' ')
    t = re.sub(r'[ \t]+\n', '\n', t)
    t = re.sub(r'\n{3,}', '\n\n', t)
    return t.strip()


def sections():
    """[(id, заголовок раздела, текст)] по порядку романа."""
    out = []
    for code, page in PARTS:
        w = raw(BASE + '/' + page)
        time.sleep(1)
        w = re.split(r'\n==\s*Примечания\s*==', w)[0]
        w = re.sub(r'\[\[Категория:[^\]]*\]\]', '', w)
        pieces = re.split(r'\n===?\s*([^=\n]+?)\s*===?\s*\n', '\n' + w)
        if len(pieces) == 1:
            out.append((code, '', clean(pieces[0])))
            continue
        head = clean(pieces[0])
        if head:
            raise SystemExit(f'{code}: текст до первого раздела — разметка поменялась, проверьте')
        for i in range(1, len(pieces), 2):
            name = pieces[i].strip()
            m = re.match(r'^([IVXLC]+)\.?\s*(.*)$', name)
            if not m:
                raise SystemExit(f'{code}: непонятный заголовок раздела «{name}»')
            out.append((f'{code}_{m.group(1)}', m.group(2).strip(), clean(pieces[i + 1])))
    return out


def main():
    check = '--check' in sys.argv
    secs = sections()
    rows = []
    diff = 0
    os.makedirs(os.path.join(OUT, 'text'), exist_ok=True)
    for sid, title, txt in secs:
        path = os.path.join(OUT, 'text', sid + '.txt')
        if check:
            old = open(path, encoding='utf-8').read() if os.path.exists(path) else None
            if old != txt + '\n':
                diff += 1
                print('отличается:', sid)
        else:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(txt + '\n')
        rows.append(f'{sid}\t{title}\t{len(txt)}')
    if not check:
        with open(os.path.join(OUT, 'index.tsv'), 'w', encoding='utf-8') as f:
            f.write('id\tзаголовок\tзнаков\n' + '\n'.join(rows) + '\n')
    print(f'{len(secs)} разделов, {sum(len(s[2]) for s in secs)} знаков' + (f', отличий: {diff}' if check else ''))
    if check and diff:
        sys.exit(1)


if __name__ == '__main__':
    main()
