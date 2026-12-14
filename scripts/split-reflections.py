#!/usr/bin/env python3
"""Разбивает daily_reflections_full.json на файлы по месяцам: reflections/01.json ... 12.json.

Источник правды — daily_reflections_full.json (редактируйте его как раньше).
Приложение загружает только файл текущего месяца (~120 КБ вместо 1,4 МБ).

    python scripts/split-reflections.py          # пересобрать файлы по месяцам
    python scripts/split-reflections.py --check  # проверить, что файлы актуальны (для CI)
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'daily_reflections_full.json'
OUT_DIR = ROOT / 'reflections'


def build():
    data = json.loads(SOURCE.read_text(encoding='utf-8'))
    months = {f'{m:02d}': {} for m in range(1, 13)}
    for key, value in data.items():
        month = key.split('-')[0]
        if month not in months:
            raise SystemExit(f'ERROR: unexpected key {key!r} in {SOURCE.name}')
        months[month][key] = value
    return {month: json.dumps(dict(sorted(items.items())), ensure_ascii=False, separators=(',', ':')) + '\n'
            for month, items in months.items()}


def main():
    files = build()
    check = '--check' in sys.argv
    stale = []
    OUT_DIR.mkdir(exist_ok=True)
    for month, content in files.items():
        path = OUT_DIR / f'{month}.json'
        current = path.read_text(encoding='utf-8') if path.exists() else None
        if current != content:
            if check:
                stale.append(path.relative_to(ROOT).as_posix())
            else:
                path.write_text(content, encoding='utf-8')
    if stale:
        print('ERROR: файлы размышлений устарели, запустите python scripts/split-reflections.py:\n  ' + '\n  '.join(stale))
        sys.exit(1)
    print('OK: reflections/01.json … 12.json ' + ('актуальны' if check else 'обновлены'))


if __name__ == '__main__':
    main()
