# Research: LLM, voice, vision, hosting

Taken 2026-12-19. **[V]** — from a source, **[A]** — assumption (spike S6/S7 or manual check).

## 1. LLM for OpenUI Lang

| Provider | Facts | Role |
| --- | --- | --- |
| Anthropic | [V] `claude-haiku-5-5` $0.10/$0.50 per 1M (up to 100K prompt), `claude-sonnet-5-5` $2/$10, `claude-opus-5-5` $4/$20; streaming, vision, structured outputs `output_config.format`; prefill is forbidden (400). Haiku 5.5: adaptive thinking by default, `{type:"disabled"}` is allowed at effort ≤ high, default effort is medium. Sonnet 5.5: turning thinking off — `{type:"between_tools"}`. https://platform.claude.com/docs/en/about-claude/models/overview . The team has a key (openui-rive ADR-0010, `@anthropic-ai/sdk`). | **default**: Haiku 5.5 for everything, Sonnet 5.5 for UI if Haiku does not keep the output valid (S6) |
| Nebius Token Factory | [V] OpenAI-compatible `https://api.tokenfactory.nebius.com/v1/`; the trip-planner cookbook uses `deepseek-ai/DeepSeek-V4.1-Flash-1017`. $50 for participants — per the hackathon README. https://docs.tokenfactory.nebius.com/api-reference/introduction.md | fallback, only if Anthropic is unavailable |
| Groq / Cerebras | [V] Groq gpt-oss-120b ~500 tok/s, 20B ~1000 tok/s; Cerebras gpt-oss-120b ~3000 tok/s. https://console.groq.com/docs/models , https://inference-docs.cerebras.ai/models/overview | not used (no keys) |
| OpenUI Gateway (Thesys) | [V] free 3K calls/month, ~100 per day; `https://api.thesys.dev/v1`. https://www.thesys.dev/pricing | not used: 100/day is too few |

Measurement from the previous project (Sonnet 5.5, prompt of 82 components, with thinking): TTFT median 5.4 s (0.9–12.9 s) — too
slow for "≤1–2 s"; hence a small prompt, thinking off, prompt caching, Haiku.

## 2. STT (voice prompt, P1)

- [V] `SpeechRecognition.start(audioTrack)` accepts a `MediaStreamTrack` (Chrome 133+ desktop, remote tracks are
  claimed too), recognition runs on Google's servers. https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/start ,
  https://groups.google.com/a/chromium.org/g/blink-dev/c/4ibjEVQ-i0s
- [A] Headless Chromium from Playwright (a Chromium build, not Chrome) has no Google Speech keys → it does not work on the
  server. So on the server STT goes through Monid (ElevenLabs STT $0.22–0.34/h) per phrase with VAD.
- Alternatives with a key: Deepgram Nova-3 $0.0048/min ($200 of credits without a card, https://deepgram.com/pricing), Groq
  Whisper v3 Turbo $0.04/h.

## 3. TTS (a 2–3 s expert voice into the bot's audio track)

- [V] The output of `speechSynthesis.speak()` cannot be captured into a MediaStream (the WICG requests are stalled).
  https://lists.w3.org/Archives/Public/public-webrtc-logs/2020Aug/0228.html
- Path: audio bytes (API) → `AudioContext.decodeAudioData` → `MediaStreamAudioDestinationNode` → the bot's track.
- Sources: Monid (ElevenLabs/HeyGen/Fish/MiniMax, SPEC §5.9 — by default the cheapest one from discover), Deepgram
  Aura $0.015–0.03/1K characters; `mespeak`/`espeak-ng` WASM — GPL-3 (not used); Kokoro-82M ONNX 86 MB — too heavy.
- Fallback without TTS: a silent track + a subtitle and an animated wave on the tile (Mute still cuts it off).

## 4. Vision (an object on the camera, P2)

A JPEG frame of ~512 px → Haiku 5.5 ("name the object in one to three words"). Out of scope until M3.

## 5. Hosting

| What | Options | Conclusion |
| --- | --- | --- |
| Node server + WS + secrets | [V] Fly.io shared-cpu-1x $2.19/month (https://docs.fly.io/about/pricing); Render free sleeps after 15 min, wake-up ~1 min (https://render.com/docs/free); Cloudflare DO — a rewrite; Vercel drops WS at the function duration limit | fallback mode (the engine in the judge's browser) |
| VM for Jitsi (UDP 10000) + server + headless Chromium | [V] DigitalOcean $0.00595/h minimum, created in < 1 min (https://www.digitalocean.com/pricing/droplets); Hetzner from €5.49/month (https://www.hetzner.com/cloud/) | **default**: one hourly VM 8 vCPU/16 GB for 2026-12-20…22 (≈$5–10), created by the humans |
| Team VPS (longhaul-vps) | live infrastructure, must not be touched | not used without an explicit decision by the humans (CONFLICTS R-3) |

TLS: Let's Encrypt inside docker-jitsi-meet; domain — a subdomain of our own domain or free DuckDNS ([A]: sslip.io/nip.io
have shared LE limits).
