#!/usr/bin/env python3
"""Проверка всех текстов приложения. Должно быть «Всё прошло».

  python3 tests/content.py          — три версии, вопросы к уроку, сверка цитат с текстом романа
  python3 tests/content.py -w       — ещё и напечатать замечания (WARN)

Что проверяется:
  • версии «Кратко», «Средне», «Подробно»: ровно 50, 150 и 500 тезисов, все части романа по порядку,
    формат, длина, 1–3 предложения, имена как в романе, цитаты {…} дословно есть в романе (tools/content.py);
  • вопросы: примерно один на 5 тезисов, «что дальше?» — меньшая часть, в каждой главе 1–5 есть вопросы,
    тексты вопросов внутри версии не повторяются (по ним строятся номера вопросов);
  • вопросы к уроку: у пролога (P3) и у каждой главы 1–2 вопроса, цитаты в них тоже сверяются с романом;
  • источник: текст романа на месте (source/text, 109 разделов).
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import content as C  # noqa: E402

CONTENT = os.path.join(ROOT, 'src', 'content')
VERSIONS = [  # файл, тезисов, вопросов (от, до)
    ('short.txt', 50, (8, 14)),
    ('mid.txt', 150, (25, 40)),
    ('full.txt', 500, (85, 120)),
]
DISCUSS_FOR = ['P3', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6']

fails = 0
SHOW_WARN = '-w' in sys.argv


def ok(cond, what):
    global fails
    if not cond:
        fails += 1
        print('  ✗ ' + what)
    return cond


def main():
    secs = C.sections()
    ok(len(secs) == 109, f'источник: 109 разделов романа ({len(secs)})')
    total_chars = sum(len(C.source_text(s)) for s in secs)
    ok(total_chars > 800000, f'источник: текст романа целиком ({total_chars} знаков)')

    for fname, need, (qmin, qmax) in VERSIONS:
        path = os.path.join(CONTENT, fname)
        if not ok(os.path.exists(path), f'есть файл src/content/{fname}'):
            continue
        theses, qs, errs, warns = C.check_file(path, need, quiet=True)
        for w, m in errs[:40]:
            print(f'  ✗ {fname}: {w}: {m}')
        fails_here = len(errs)
        globals()['fails'] += fails_here
        if SHOW_WARN:
            for w, m in warns:
                print(f'  · {fname}: {w}: {m}')
        # части романа по порядку и все на месте
        order = []
        for t in theses:
            ch = C.chapter_of(t.secs[0]) if t.secs else None
            if ch and (not order or order[-1] != ch):
                order.append(ch)
        ok(order == list(C.CHAPTERS), f'{fname}: все части романа по порядку ({" ".join(order)})')
        # вопросы
        nq, nn = len(qs), sum(q.kind == 'n' for q in qs)
        ok(qmin <= nq <= qmax, f'{fname}: вопросов {nq} (нужно {qmin}–{qmax})')
        ok(0 < nn <= 0.35 * nq, f'{fname}: «что дальше?» — {nn} из {nq} (меньшая часть)')
        by_ch = {}
        for q in qs:
            if q.after:
                ch = C.chapter_of(theses[q.after - 1].secs[0])
                by_ch[ch] = by_ch.get(ch, 0) + 1
        for ch in ['G1', 'G2', 'G3', 'G4', 'G5']:
            ok(by_ch.get(ch, 0) >= 1, f'{fname}: в главе {ch} есть вопросы ({by_ch.get(ch, 0)})')
        texts = [q.text for q in qs]
        ok(len(set(texts)) == len(texts), f'{fname}: тексты вопросов не повторяются')
        # «что дальше?»: ответ появляется в ближайших тезисах — поэтому вопрос не может стоять в самом конце версии
        if qs:
            ok(qs[-1].kind != 'n' or qs[-1].after < len(theses), f'{fname}: «что дальше?» не стоит после последнего тезиса')
        print(f'{fname}: тезисов {len(theses)}, вопросов {nq} (на понимание {nq - nn}, «что дальше?» {nn}), замечаний {len(warns)}'
              + ('' if not fails_here else f', ошибок {fails_here}'))

    # вопросы к уроку
    dpath = os.path.join(CONTENT, 'discuss.txt')
    if ok(os.path.exists(dpath), 'есть файл src/content/discuss.txt'):
        d, errs = C.parse_discuss(dpath)
        for n, m in errs:
            ok(False, f'discuss.txt: стр. {n}: {m}')
        for ch in DISCUSS_FOR:
            items = d.get(ch, [])
            ok(1 <= len(items) <= 2, f'discuss.txt: у {ch} 1–2 вопроса ({len(items)})')
            for it in items:
                e, w = [], []
                C.check_text(f'discuss {ch}', it, e, w, 'вопрос к уроку')
                e = [x for x in e if 'фигурных скобках' not in x[1]]  # в вопросах к уроку цитаты разрешены
                for where, m in e:
                    ok(False, f'{where}: {m}')
                ok(it.endswith('?'), f'discuss.txt {ch}: вопрос заканчивается «?»: {it[:50]}')
                chsecs = [s for s in secs if C.chapter_of(s) == ch] or list(secs)
                for qt in C.quotes(it):
                    for frag in re.split(r'…|\.\.\.', qt):
                        if C.norm(frag).strip():
                            ok(C.find_quote(frag, chsecs) not in (None,), f'discuss.txt {ch}: цитата есть в романе: {{{frag.strip()[:50]}}}')
        extra = [k for k in d if k not in DISCUSS_FOR]
        ok(not extra, f'discuss.txt: лишние части {extra}')

    # заставка: 6 сцен, тезисы и цитаты сверены с романом
    spath = os.path.join(CONTENT, 'splash.txt')
    if ok(os.path.exists(spath), 'есть файл src/content/splash.txt'):
        scenes, errs = C.parse_splash(spath)
        for n, m in errs:
            ok(False, f'splash.txt: стр. {n}: {m}')
        ok(len(scenes) == C.SPLASH_N, f'splash.txt: сцен {len(scenes)} (нужно {C.SPLASH_N})')
        ok(all(C.quotes(sc['text']) for sc in scenes), 'splash.txt: в каждой сцене есть цитата из романа')

    print('\nВсё прошло' if not fails else f'\nНе прошло: {fails}')
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
