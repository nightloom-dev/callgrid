# Допущения

Дыры и противоречия в ТЗ, которые агент закрыл допущением. Каждое показывается на ближайшем демо.
Статусы: `open` (ждёт демо) · `confirmed` · `rejected` (→ задачи на переделку).

| ID | Дыра в ТЗ | Допущение | Веха | Статус |
| --- | --- | --- | --- | --- |
| A-1 | §4.2: у сообщений WS только поле `t`, времени нет | у каждого сообщения обязательный `ts` (мс, `Date.now()`); без `t` или `ts` парсер отвергает сообщение | M0 | open |
| A-2 | §4.2: поля `tile.upsert` — «`TileSpec`», плоско или вложенно — не сказано | вложенно: `{t, ts, tile: TileSpec}`, поля плитки не смешиваются с конвертом | M0 | open |
| A-3 | §4.2: у `poll.open` / `poll.close` общая строка полей `pollKey, question, options[]` | `poll.close` несёт только `{pollKey}` | M0 | open |
| A-4 | §4.2: `bot.*`, `tile.muted`, `tile.kicked` — «`key` или `toolId`» | хотя бы одно из двух, можно оба (инструмент после `tool.bind`); ни одного — парсер отвергает | M0 | open |
| A-5 | §4.1: `order` — «порядок входа (= порядок в root)»; место Switchboard и Tool-плиток до привязки не задано | `0` — Switchboard, `1..7` — позиция в root, `8+` — Tool-плитки до привязки по порядку входа | M0 | open |
| A-6 | §4.2, §5.7: хост-плитку «вносит» инструмент — порядок сообщений и судьба ключа `tool:<toolId>` не заданы | `tool.bind` приходит до первого `tile.upsert` ключа хоста; ключ `tool:<toolId>` исчезает на `tool.bind` / `tool.leave` без `tile.remove` | M0 | open |
| A-7 | §5.2: у need `args: object` — форма не задана | `args` = вход способности из §5.5 (`prices {items}`, `opinions {items, source}`, `weather {city, days}`, `places {city, kinds}`, `search {q}`), объединение по `capability`, закрытые объекты (structured outputs) | M0 | open |
