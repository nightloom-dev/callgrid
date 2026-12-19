# Модуль tiles

- Владелец: naezo (см. OWNERS)
- Пути: `src/modules/tiles/`, `tests/tiles/`, `assets/` (шрифты Inter, OFL — `assets/fonts/OFL.txt`)
- Контракты: `src/contracts/tiles.ts` (TileSpec/TileProps), `src/contracts/ports.ts` (TileRenderer)
- Связанные ADR: ADR-0003, ADR-0006 (`draw` → `false` для статичного кадра)

## Назначение

Рисует плитки на canvas 640×360 (SPEC §6.3, §7): каркас (рамка, заголовок, тело, нижняя строка), токены,
твины, вход/выход, скелетон для `partial`. Зависит только от TileSpec и порта TileRenderer. Готовы все 11 видов (10 из SPEC §7 и служебная `Tool`).

## Публичный API

- `tileRenderers` — `TileRendererMap` (в коде пока `satisfies Partial<…>`): `draw(ctx, spec, now)`, `now` в мс;
  состояние твинов/входа — по `spec.key`. По ADR-0006 `draw` возвращает `false` для статичного кадра; сейчас все
  рендереры возвращают `void` (= перерисовка каждый тик): callgrid-0fi.61.
- `loadFonts(base?)` — FontFace Inter (latin+cyrillic, 400/700) до первого кадра.
- `startExit(key, now)` — запустить выход («👋» 600 мс). **Движок обязан вызвать `forget(key)` после выхода**, иначе
  состояние ключа утечёт и повторный вход с тем же ключом не анимируется.
- `forget(key)` — сбросить состояние ключа.

## Зависит от

Только `src/contracts`. Браузерный canvas 2D, новых npm-зависимостей нет.

## Заметки для воркера

- Текст ≥ 24 px, главные числа ≥ 72 px; подгонка — `fitText` (сжатие до 24, затем «…»).
- Контраст AC-18 (решение лида): для ТЕКСТА (и заливок под текстом) красный — `C.outsiderText` `#FF9BAB`
  (9.6:1 к фону `#0B0F1A`); `#FF5370` (6.1:1) — только для нетекстовых элементов (бары, рамки, точки).
- Тикер Switchboard — моноширинный (AC-11), `MONO`.
- Switchboard: до 6 строк; при переполнении 5 строк + «+N more» с суммой `costUsd` скрытых.
- Тест `tests/tiles/chromium.test.ts` меряет текст в реальном Chromium; без браузера пропускается
  (`CHROMIUM_PATH` — свой бинарник).
