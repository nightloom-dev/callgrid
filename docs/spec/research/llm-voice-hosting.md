# Исследование: LLM, голос, зрение, хостинг

Снято 2026-12-19. **[П]** — по источнику, **[Д]** — допущение (спайк S6/S7 или ручная проверка).

## 1. LLM для OpenUI Lang

| Провайдер | Факты | Роль |
| --- | --- | --- |
| Anthropic | [П] `claude-haiku-5-5` $0.10/$0.50 за 1M (до 100K промпта), `claude-sonnet-5-5` $2/$10, `claude-opus-5-5` $4/$20; стриминг, vision, structured outputs `output_config.format`; префилл запрещён (400). Haiku 5.5: мышление адаптивное по умолчанию, `{type:"disabled"}` допустим при effort ≤ high, effort по умолчанию medium. Sonnet 5.5: выключение мышления — `{type:"between_tools"}`. https://platform.claude.com/docs/en/about-claude/models/overview . Ключ у команды есть (openui-rive ADR-0010, `@anthropic-ai/sdk`). | **по умолчанию**: Haiku 5.5 на всё, Sonnet 5.5 для UI, если Haiku не держит валидность (S6) |
| Nebius Token Factory | [П] OpenAI-совместимый `https://api.tokenfactory.nebius.com/v1/`; cookbook trip-planner берёт `deepseek-ai/DeepSeek-V4.1-Flash-1017`. $50 участникам — по README хакатона. https://docs.tokenfactory.nebius.com/api-reference/introduction.md | запасной, только если Anthropic недоступен |
| Groq / Cerebras | [П] Groq gpt-oss-120b ~500 ток/с, 20B ~1000 ток/с; Cerebras gpt-oss-120b ~3000 ток/с. https://console.groq.com/docs/models , https://inference-docs.cerebras.ai/models/overview | не берём (ключей нет) |
| OpenUI Gateway (Thesys) | [П] free 3K вызовов/мес, ~100 в день; `https://api.thesys.dev/v1`. https://www.thesys.dev/pricing | не берём: 100/день мало |

Замер прошлого проекта (Sonnet 5.5, промпт 82 компонентов, с мышлением): TTFT медиана 5,4 с (0,9–12,9 с) — слишком
медленно для «≤1–2 с»; отсюда маленький промпт, мышление выключено, prompt caching, Haiku.

## 2. STT (голосовой промпт, P1)

- [П] `SpeechRecognition.start(audioTrack)` принимает `MediaStreamTrack` (Chrome 133+ desktop, заявлены и
  remote-треки), распознавание серверное у Google. https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/start ,
  https://groups.google.com/a/chromium.org/g/blink-dev/c/4ibjEVQ-i0s
- [Д] В headless Chromium из Playwright (сборка Chromium, не Chrome) нет ключей Google Speech → не работает на
  сервере. Поэтому на сервере STT — через Monid (ElevenLabs STT $0.22–0.34/ч) по фразам с VAD.
- Альтернативы с ключом: Deepgram Nova-3 $0.0048/мин ($200 кредитов без карты, https://deepgram.com/pricing), Groq
  Whisper v3 Turbo $0.04/ч.

## 3. TTS (голос эксперта 2–3 с в аудиотрек бота)

- [П] Вывод `speechSynthesis.speak()` в MediaStream не захватывается (запросы WICG висят).
  https://lists.w3.org/Archives/Public/public-webrtc-logs/2020Aug/0228.html
- Путь: байты аудио (API) → `AudioContext.decodeAudioData` → `MediaStreamAudioDestinationNode` → трек бота.
- Источники: Monid (ElevenLabs/HeyGen/Fish/MiniMax, SPEC §5.9 — по умолчанию самый дешёвый из discover), Deepgram
  Aura $0.015–0.03/1K символов; `mespeak`/`espeak-ng` WASM — GPL-3 (не берём); Kokoro-82M ONNX 86 МБ — тяжело.
- Фолбэк без TTS: тихий трек + субтитр и анимированная волна на плитке (Mute всё равно обрывает).

## 4. Зрение (предмет с камеры, P2)

Кадр JPEG ~512 px → Haiku 5.5 («назови предмет одним-тремя словами»). Вне скоупа до M3.

## 5. Хостинг

| Что | Варианты | Вывод |
| --- | --- | --- |
| Node-сервер + WS + секреты | [П] Fly.io shared-cpu-1x $2.19/мес (https://docs.fly.io/about/pricing); Render free засыпает через 15 мин, подъём ~1 мин (https://render.com/docs/free); Cloudflare DO — переписывание; Vercel рвёт WS по длительности функции | запасной режим (движок в браузере судьи) |
| VM под Jitsi (UDP 10000) + сервер + headless Chromium | [П] DigitalOcean $0.00595/ч минимальная, создание < 1 мин (https://www.digitalocean.com/pricing/droplets); Hetzner от €5.49/мес (https://www.hetzner.com/cloud/) | **по умолчанию**: одна почасовая VM 8 vCPU/16 ГБ на 2026-12-20…22 (≈$5–10), создают люди |
| Командный VPS (longhaul-vps) | живая инфраструктура, трогать нельзя | не используем без явного решения людей (CONFLICTS R-3) |

TLS: Let's Encrypt внутри docker-jitsi-meet; домен — поддомен своего домена или бесплатный DuckDNS ([Д]: у
sslip.io/nip.io общие лимиты LE).
