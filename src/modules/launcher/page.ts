// Страница `/` лаунчера (SPEC §6.5, AC-3: без слов meeting/assistant/copilot). Одна строка JS: POST и автоповтор.
const VIDEO_URL = process.env.DEMO_VIDEO_URL ?? '#';

export const PAGE = `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>callgrid</title>
<body style="font:18px system-ui;max-width:34em;margin:4em auto;padding:0 1em">
<h1>callgrid</h1>
<p>A video call instead of a chat: the participants are the components.</p>
<button id="go" style="font-size:1.2em;padding:.6em 1.2em">Start my call</button>
<p id="msg" role="status"></p>
<ol><li>Click the button and wait a few seconds.</li><li>Ask for something in the chat.</li><li>Admit, mute or kick the guests that knock.</li></ol>
<p><a href="${VIDEO_URL}">Watch the video</a></p>
<script>
const msg = document.getElementById('msg'), go = document.getElementById('go');
async function start() {
  go.disabled = true; msg.textContent = 'Starting…';
  const r = await fetch('api/sessions', { method: 'POST' }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  if (r && r.ok) { location.href = j.url; return; }
  if (r && r.status === 429) {
    msg.textContent = 'Limit: too many calls per hour from your address, try again in ' + Math.ceil((j.retryAfter || 3600) / 60) + ' min.'; go.disabled = false; return;
  }
  if (r && r.status === 503) {
    let n = j.retryAfter || 10;
    const tick = () => { if (n <= 0) return start(); msg.textContent = 'All rooms are busy, retrying in ' + n-- + ' s'; setTimeout(tick, 1000); };
    return tick();
  }
  msg.textContent = 'Something went wrong, try again.'; go.disabled = false;
}
go.onclick = start;
</script>`;
