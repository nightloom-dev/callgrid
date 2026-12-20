# Вехи

Веха = вертикальный срез, который можно запустить и посмотреть. Текущая — с `status: active`.
Статусы: planned · active · demo (ждёт гейтов) · done.
Гейты выключены (`gates = false`): демо вехи — сообщением `to:human`. Срок M3 — freeze, не двигаем.

## M0: Сквозной путь на записях в настоящем Jitsi — status: done (2026-12-19 20:00Z; ручная проверка AC-1 — у человека)

- Эпик: callgrid-7ab
- Срок: 2026-12-19 19:00Z (спайки S0–S8 и go/no-go — 16:00Z, контракт v0 — 15:00Z)
- Гейты: —
- Цель: `--fake-llm --fake-monid` + локальный Jitsi: запрос в чат → стук с записанной ценой → Admit → ≥ 3 плитки
  по мере statement'ов → Mute FilterToggle пересчитывает бары → Kick убирает только карточку.
- AC вехи: AC-0.1…AC-0.10 (спайки), AC-1, AC-2 (частично)
- Критерии демо: все спайки решены или с запасным планом; контракт v0 заморожен; AC-1 проходит в e2e-live и вручную.
- Как запустить демо (вручную, ~5 мин):
  1. `npm run jitsi:dev` (стенд на http://localhost:8000), затем `npm run build`.
  2. `JWT_APP_SECRET=$(grep -m1 '^JWT_APP_SECRET=' .jitsi-dev/.env | cut -d= -f2-) npm run dev -- --fake-llm --fake-monid`
     печатает две ссылки: `engine:` откройте в Chromium и не закрывайте, `human:` откройте в другом окне (вы модератор).
  3. В чат: «Сравни Sony WH-1000XM5, AirPods Max и Bose QC Ultra». В лобби стучат 🛒/💬 с ценой: Admit.
  4. Плитки входят по одной (≥ 3). Mute у «Отзывы Reddit»: бары пересчитаны, на Switchboard «0 LLM tokens».
     Kick «AirPods Max»: уходит только карточка.
  Автоматически: `JITSI_URL=http://localhost:8000 npm run e2e:live` (AC-1, ~16 с).
- Запасной план: S1/S2 — headful под Xvfb, iframe/страница на бота, ≤ 6 плиток; S3 — «Kick = Deny»; нет докера — meet.jit.si.
- Новые допущения: A-11 (ComparisonCard без фото), A-12 (mapArgs без strict structured output).
  Лобби по JWT держит свой модуль Prosody `callgrid_lobby_bypass` (ADR-0004): на meet.jit.si его нет.
- Отчёт арх-аудита: 2026-12-19 16:10Z на 4ddf921 (доки 77959ef); критично — 7ab.36 (session.init и плитка оператора не связаны в main.ts); хвосты 0fi.44–0fi.47. Подробно — bd comment callgrid-7ab.

## M1: Живой А-лайт — status: done (2026-12-20 10:00Z)

- Эпик: callgrid-0fi
- Срок: 2026-12-20 01:00Z
- Гейты: —
- Цель: настоящие planner, discover/inspect/run, 3–4 стука, Deny/Admit, стрим, failover на пустом, ledger на Switchboard.
- AC вехи: AC-7, AC-9, AC-12, AC-13, AC-14
- Критерии демо: сценарий А-лайт живьём: плитки входят по ходу стрима, Kick не переподключает остальных, пустой ответ уходит во failover.
- Как запустить демо: `npm run jitsi:dev` (локальный Jitsi, http://localhost:8000) → `npm run dev -- --fake-llm --fake-monid` (без ключей; живьём — `npm run dev`, ключи в `.env`, Monid только после spend cap) → открыть ссылку `human:` из вывода сервера → в чат «Сравни Sony WH-1000XM5, AirPods Max и Bose QC Ultra» → в Lobby Admit стучащимся (Deny — выпадает из плана) → плитки входят по ходу стрима; Kick карточки — остальные не переподключаются; failover — `--fake-monid=empty|slow|timeout` (альтернатива стучится ≤ 2 с). Автопроверка: `JITSI_URL=http://localhost:8000 npm run e2e:live` (AC-7, AC-9, AC-13, AC-14).
- Запасной план: нет кредитов Monid — `--fake-monid`; LLM медленный — Sonnet 5.5, малый промпт, UI на первом Admit.
- Новые допущения: A-14 (Kick работающего инструмента — бейдж «$0.00 · kicked»); хост-плитка Reddit появляется только с данными (после done альтернативы); сценарии `--fake-monid=empty|slow|timeout` действуют на первый run, в проде фейки и `--replay` запрещены (AC-6).
- Отчёт арх-аудита: 2026-12-19 20:37Z на 22a3813 — пройден с замечаниями. depcruise (INV-6..9), tsc, knip, jscpd чисто; находки M0 закрыты. Расхождения → задачи: 0fi.62 (ledger на Switchboard: rows всегда [] — цель вехи, в работе), 0fi.61 и 0fi.63 и 0fi.64 → M2 (ADR-0006 в tiles, лимиты §5.4 в проде, два таймера TTL), 0fi.66 → M3 (setup.sh без модуля lobby_bypass), 0fi.65 (INV-10 knip --production) отложена до после подачи. ARCHITECTURE.md и docs/modules сверены с кодом.
- Не проверено: AC-12 живьём (ledger в долларах Monid) — после spend cap (wisp-93b, 0fi.59).

## M2: Сценарий А полностью — status: done (2026-12-20 10:00Z; срок 09:00Z пропущен)

- Эпик: callgrid-kqg
- Срок: 2026-12-20 09:00Z
- Гейты: —
- Цель: финальные плитки А, хост-плитки, голос и обрыв, cap и `$0-only`, лаунчер локально, e2e-live зелёный, бюджеты задержек.
- AC вехи: AC-8, AC-11, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21 (P1: AC-27)
- Критерии демо: Mute/Poll/Kick → кадр ≤ 150 мс без LLM; Switchboard показывает строки OpenUI Lang и экономику; встреча ≤ $0.01.
- Как запустить демо: как в M1 (`npm run jitsi:dev` → `npm run dev -- --fake-llm --fake-monid` → ссылка `human:`) → запрос в чат → Admit → в комнате плитки А и Switchboard (строки OpenUI Lang, $, «0 LLM tokens» после Mute/Poll/Kick) → Mute Switchboard → `$0-only`, платные не стучатся; «on» в личку Switchboard → снова `paid` (ADR-0008); Kick карточки → кадр ≤ 150 мс. Автопроверка: `JITSI_URL=http://localhost:8000 npm run e2e:live` (AC-8, AC-11, AC-15, AC-17, AC-20).
- Запасной план: режем P2 → P1 → MapView-плитки → Radar → LineChart в А; голос — субтитры без звука.
- Новые допущения: Kick уводит бота из комнаты только после кадра с ответом brain (запасной срок 2 с, kqg.62); призрак бота после падения Chromium живёт ≤ 10 с (Prosody `smacks_hibernation_time`, hzf.16); unmute плитки — приватное «on» ей в чат (ADR-0008); после Mute и unmute Switchboard режим на плитке обновляется сразу (kqg.52).
- Не проверено: живой LLM (kqg.43) и Monid (kqg.49) — ждут подтверждения и spend cap (wisp-93b); вручную у человека AC-16, AC-18, AC-19.
- Отчёт арх-аудита: 2026-12-20 07:41Z на 9562c82 — не пройден: блокер AC-21 (P0 вехи). depcruise (INV-6..9), tsc, knip, jscpd чисто. Хост-плитка входит своим view-ботом, привязанный tool-бот дублирует её и уходит по `tool.leave` лобби после done; аллокатора «транзитных ≤ 1» нет; unit-теста AC-21 нет → kqg.55 (P1). P3: kqg.56 (`llmTokensLastAction` всегда 0, проверка AC-8 «0 LLM tokens» пустая), kqg.57 (TTS без строки ledger, §5.9), kqg.58 (код только для тестов: `spend.prompt`, `lobby.ledger`, `voice.stop`/`paid`). Третий раз подряд мёртвый прод-код → предлагаю поднять 0fi.65 (INV-10 `knip --production`) после правки конфига knip. На посадке: 0fi.64, kqg.42 (ADR-0008), kqg.48. ARCHITECTURE.md (потоки 0, 2–5, ADR-0008) и docs/modules сверены с кодом. Итог: блокер AC-21 закрыт kqg.55 (737ad0b), kqg.56–58 и 0fi.64 смержены; e2e-live AC-8/15/20 зелёные дважды подряд 2026-12-20 09:40Z.

## M3: Сценарий Б, публичная ссылка, freeze — status: done (2026-12-20 11:28Z)

- Эпик: callgrid-hzf
- Срок: 2026-12-20 16:00Z (freeze)
- Гейты: —
- Цель: плитки Б, Poll, перерождение, лаунчер на VM с лимитами, судья ≤ 15 с, README без запрещённых слов.
- AC вехи: AC-2, AC-3, AC-5, AC-6, AC-10, AC-22, AC-23, AC-24 (P1: AC-28)
- Критерии демо: судья по ссылке за ≤ 15 с в комнате, Admit/Mute/Kick работают; два домена в одной комнате; секретов нет.
- Как запустить демо: `npm run jitsi:dev` → `ENGINE_MODE=chromium npm run dev -- --fake-llm --fake-monid` → открыть `launcher:` из консоли → «Start my call» (откроется комната Jitsi) → запрос А («Сравни Sony WH-1000XM5, AirPods Max и Bose QC Ultra») → Admit → плитки А → «План на 3 дня в Лиссабоне» → плитки Б (MapView, Itinerary, прогноз, бюджет) входят в ту же комнату → ответ в Poll («museums») меняет пины и шаги. Живьём: без `--fake-*`, ключи в `.env`.
- Запасной план: VM не готова — JaaS + Fly/Render или движок в браузере судьи (IFrame API); после freeze только багфиксы.
- e2e-live на фейках 2026-12-20 10:46Z: 21 passed, 5 skipped (fixme/P2); флейки только под нагрузкой соседних проектов (load 10+): AC-17 «обрыв после Mute» 355 мс > 300, AC-23 третья сессия — `engine.ready timeout`; отдельно 3/3 и 5/5. Живой сценарий А (живой LLM + живой Monid) — 5 прогонов: плитки, голос, ledger в $; найдено и починено hzf.19–23, 26–29 (после hzf.28 цены в USD, после hzf.29 — отдельный run цен на товар). Живой прогон 11:20Z: Litescrape `/google/shopping` отвечает 7–8 с на товар — у бюджета SPEC §9 «Run ≤ 8 с»; 2 из 3 run по таймауту, BarChart из одного товара, verdict «$0» (Max−Min по одной цене). Ручка `RUN_TIMEOUT_MS` из env — hzf.30; поднимать ли лимит на живом демо — решает человек.
- Новые допущения: программа Б на фейках — запись текущего промпта (hzf.18): имена плиток Б английские («Budget», «Day plan»), варианты Poll food/museums/…; Itinerary (days) входит в комнату Б своим ботом; JSON ответа Haiku берётся и из прозы (hzf.19); Idempotency-Key с не-ASCII или длиннее 64 — sha256 (hzf.20), ключ run уникален на сессию (hzf.21); живой Monid в M3 проверен только на тестовом балансе $1 при cap сессии $0.03 — SerpApi ($0.015) и Cars.com блокируются cap, данные дают Litescrape и EveryInfra; призрак бота ≤ 10 с (`smacks_hibernation_time = 10` в `.jitsi-dev/.env`: `deploy/jitsi-dev.sh` не дописывает новые ключи в существующий файл).
- Не проверено: VM + домен и судья по публичной ссылке ≤ 15 с (AC-2, AC-22) — ждут человека; вручную у человека AC-1 (кадр), AC-16, AC-18, AC-19; видео.
- Отчёт арх-аудита: 2026-12-20 10:30Z на f08943f — пройден с замечаниями. depcruise (INV-6..9), tsc, knip, jscpd чисто; ADR-0001..0008 соблюдены; расхождения M2 смержены. Задача: hzf.26 (P1: после `tool.bind` хост-плитка теряла голос, Mute, Kick) — смержена (#184). Без задач: P2 «транзитный ≤ 1» считает «хост ещё неизвестен» как «хоста нет»; P3 DEMO_VIDEO_URL, LLM_MODEL_FAST, LLM_MODEL_UI нет в `.env.example`. Подробно — bd comment callgrid-hzf.
