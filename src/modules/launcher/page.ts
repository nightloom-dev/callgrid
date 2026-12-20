// Launcher page `/` (SPEC §6.5, AC-3: none of the three forbidden words, not even in comments).
// Start button: POST api/sessions → redirect; 429 limit; 503 busy with auto-retry (#msg, e2e ac-23).
// The call window replays the real prod run of 2026-12-20 (headphones): knocks, tiles joining, then on scroll
// Mute "Reddit complaints" (rings 6.3 → 6, 0 LLM tokens) and Kick "AirPods Max" (airpods = null, verdict holds).
const VIDEO_URL = process.env.DEMO_VIDEO_URL ?? '#';
const GITHUB_URL = 'https://github.com/nightloom-dev/callgrid';

const CSS = `
:root{--paper:oklch(0.972 0.011 85);--paper-2:oklch(0.948 0.013 85);--ink:oklch(0.23 0.02 265);--ink-2:oklch(0.46 0.018 265);
--rule:oklch(0.85 0.015 85);--accent:oklch(0.47 0.19 262);--accent-soft:oklch(0.93 0.04 262);--pos:oklch(0.48 0.11 152);--neg:oklch(0.52 0.15 30);
--serif:"Gloock","Iowan Old Style","Palatino Linotype",Georgia,serif;--sans:"Hanken Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif;
--mono:ui-monospace,"SFMono-Regular",Menlo,monospace;--ease-out:cubic-bezier(0.23,1,0.32,1);--r:8px}
*{box-sizing:border-box}
html{background:var(--paper);color:var(--ink)}
body{margin:0;font:16px/1.55 var(--sans);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
a{color:inherit}
.wrap{max-width:1480px;margin:0 auto;padding:0 clamp(18px,3vw,48px)}
.cap{font:600 11.5px/1.2 var(--sans);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-2)}
header{display:flex;align-items:center;gap:24px;height:64px;border-bottom:1px solid var(--rule)}
.mark{font:28px/1 var(--serif);letter-spacing:-.01em;text-decoration:none}
.live{display:flex;align-items:center;gap:8px}
.live i{width:7px;height:7px;border-radius:50%;background:var(--pos)}
header nav{margin-left:auto;display:flex;gap:24px;font-weight:500}
header nav a{text-decoration:none;border-bottom:1px solid var(--rule)}
header nav a:hover{border-color:var(--ink)}
.hero{position:relative}
@media (min-width:1000px){.hero{height:calc(100vh + 35vh)}.scene{position:sticky;top:0;height:100vh;min-height:720px}}
.scene{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:clamp(24px,3.4vw,64px);padding-top:clamp(20px,4vh,44px);padding-bottom:24px}
.lede{display:flex;flex-direction:column;min-width:0}
h1{font:400 clamp(46px,min(5.6vw,10.6vh),96px)/0.98 var(--serif);letter-spacing:-.025em;margin:0 0 22px}
h1 em{font-style:normal;color:var(--accent)}
.sub{font-size:clamp(16px,1.15vw,18px);max-width:34em;margin:0 0 26px}
.cta{display:flex;flex-wrap:wrap;align-items:center;gap:14px 22px}
.go{font:600 18px/1 var(--sans);color:var(--paper);background:var(--ink);border:0;border-radius:999px;padding:18px 30px;cursor:pointer;transition:transform .16s var(--ease-out),background-color .2s ease}
.go:hover{background:var(--accent)}
.go:active{transform:scale(.97)}
.go:disabled{opacity:.6;cursor:wait}
.go span{display:inline-block;margin-left:10px}
.watch{font-weight:600;text-decoration:none;border-bottom:1.5px solid var(--ink)}
.msg{min-height:1.4em;margin:10px 0 0;color:var(--ink-2);font-size:14.5px}
.fact{margin:6px 0 0;font-size:14.5px;color:var(--ink-2);max-width:40em}
.fact b{color:var(--ink);font-weight:600}
.steps{list-style:none;margin:26px 0 0;padding:18px 0 0;counter-reset:s;border-top:1px solid var(--rule);display:grid;gap:6px}
.steps li{counter-increment:s;display:grid;grid-template-columns:34px 1fr;align-items:baseline;color:var(--ink-2);transition:color .3s ease}
.steps li::before{content:counter(s,decimal-leading-zero);font:600 12.5px var(--sans);letter-spacing:.06em}
.steps li.now{color:var(--ink)}
.steps li.now::before{color:var(--accent)}
.steps small{display:block;font-size:14px;color:var(--accent);opacity:0;transition:opacity .3s ease}
.steps li.now small{opacity:1}
.call{min-width:0;border:1px solid var(--ink);border-radius:14px;background:var(--paper-2);display:grid;grid-template-columns:minmax(200px,250px) 1fr;grid-template-rows:auto 1fr;overflow:hidden;align-self:start}
.bar{grid-column:1/-1;display:flex;align-items:center;gap:16px;padding:10px 16px;border-bottom:1px solid var(--ink);background:var(--paper)}
.bar .room{font-weight:600}
.bar .n{margin-left:auto}
.lobby{border-right:1px solid var(--rule);padding:14px 14px 16px;display:flex;flex-direction:column;gap:12px;min-width:0}
.ask{background:var(--paper);border:1px solid var(--rule);border-radius:var(--r) var(--r) var(--r) 2px;padding:9px 11px;font-size:14px;line-height:1.4;opacity:0;transform:translateY(6px);transition:opacity .5s var(--ease-out),transform .5s var(--ease-out)}
.ask .cap{display:block;margin-bottom:4px;font-size:10.5px}
.ask.on{opacity:1;transform:none}
.door{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.knock{display:grid;grid-template-columns:18px 1fr auto;column-gap:8px;align-items:center;padding:7px 8px;border:1px solid var(--rule);border-radius:6px;background:var(--paper);font-size:13.5px;line-height:1.25;opacity:0;transform:translateX(14px);transition:opacity .45s var(--ease-out),transform .45s var(--ease-out),background-color .3s ease,border-color .3s ease}
.knock.on{opacity:1;transform:none}
.knock .e{filter:grayscale(1);font-size:13px}
.knock b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.knock .p{grid-column:2;color:var(--ink-2);font-size:12px}
.knock .act{grid-row:1/3;grid-column:3;font:600 11px/1 var(--sans);letter-spacing:.08em;text-transform:uppercase;padding:6px 8px;border-radius:4px;border:1px solid var(--ink)}
.knock.in{border-color:var(--accent);background:var(--accent-soft)}
.knock.in .act{background:var(--accent);border-color:var(--accent);color:var(--paper)}
.grid{padding:14px;display:grid;grid-template-columns:1fr 1fr;gap:10px;align-content:start;perspective:1400px;min-width:0}
.tile{position:relative;background:var(--paper);border:1px solid var(--rule);border-radius:var(--r);padding:12px 14px 30px;min-width:0;opacity:0;transform:rotateX(-38deg) translateY(10px);transform-origin:50% 0;transition:opacity .6s var(--ease-out),transform .6s var(--ease-out),border-color .3s ease}
.tile.on{opacity:1;transform:none}
.tile.wide{grid-column:1/-1}
.tile h3{margin:0;font:600 13.5px/1.2 var(--sans)}
.tile:has(.ring) h3{padding-right:46px}
.tag{position:absolute;left:10px;bottom:8px;font:500 11px/1 var(--sans);color:var(--ink-2);display:flex;gap:6px;align-items:center}
.tag::before{content:"M";font:600 9px/1 var(--sans);border:1px solid currentColor;border-radius:2px;padding:1px 2px}
.price{font:400 34px/1.05 var(--serif);letter-spacing:-.01em;margin-top:4px}
.ring{position:absolute;top:12px;right:12px;width:42px;height:42px}
.ring circle+circle{transition:stroke-dasharray .6s var(--ease-out)}
.ring text{font:600 11px var(--sans);fill:var(--ink)}
.chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}
.chips span{font-size:11.5px;line-height:1;padding:4px 6px;border-radius:3px;border:1px solid}
.chips .y{color:var(--pos);border-color:color-mix(in oklch,var(--pos) 45%,transparent)}
.chips .n{color:var(--neg);border-color:color-mix(in oklch,var(--neg) 45%,transparent)}
.sw{display:grid;grid-template-columns:auto 1fr;gap:4px 22px;align-items:start}
.sw .big{font:400 38px/1 var(--serif);margin-top:6px}
.sw .paid{font-size:12.5px;color:var(--ink-2);margin-top:4px}
.sw ol{list-style:none;margin:0;padding:0;font-size:12px;display:grid;gap:1px;grid-row:1/4;grid-column:2}
.sw li{display:flex;justify-content:space-between;gap:10px;border-bottom:1px dotted var(--rule)}
.sw li span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw ol,.sw code{opacity:0;transition:opacity .5s ease}
.sw.done ol,.sw.done code{opacity:1}
.sw code{grid-column:1/-1;font:11.5px/1.3 var(--mono);color:var(--accent);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:6px}
.verdict .big{font:400 42px/1 var(--serif);color:var(--accent);margin:8px 0 2px}
.verdict p{margin:0;font-size:13px;color:var(--ink-2)}
.verdict .wait{display:none;font-size:13px;color:var(--accent)}
.verdict.busy .wait{display:block}
.verdict.busy .big,.verdict.busy p{opacity:.25}
.flt{padding:10px 14px 28px;display:flex;align-items:center;gap:10px}
.flt h3{flex:1}
.tog{width:34px;height:20px;border-radius:999px;background:var(--ink);position:relative;flex:none;transition:background-color .3s ease}
.tog::after{content:"";position:absolute;top:3px;left:17px;width:14px;height:14px;border-radius:50%;background:var(--paper);transition:left .3s var(--ease-out)}
.flt em{font:600 12px var(--sans);font-style:normal;letter-spacing:.06em;min-width:2.2em}
.flt.off .tog{background:var(--rule)}
.flt.off .tog::after{left:3px}
.flt.off em{color:var(--neg)}
.flt.off .tag::after{content:"· muted";color:var(--neg)}
.tile .kick{position:absolute;inset:0;border-radius:inherit;display:grid;place-items:center;align-content:center;gap:4px;text-align:center;padding:12px;background:color-mix(in oklch,var(--paper) 70%,transparent);font:400 26px var(--serif);color:var(--neg);opacity:0;pointer-events:none;transition:opacity .2s ease}
.tile .kick small{font:400 13px/1.4 var(--sans);color:var(--ink-2)}
.tile.kicking .kick,.tile.kicked .kick{opacity:1}
.tile.kicked{background:transparent;border-style:dashed;border-color:var(--ink-2)}
.tile.kicked>*:not(.kick){opacity:0;transition:opacity .2s ease}
.tile.kicked .kick{background:transparent}
.sec{border-top:1px solid var(--ink);padding:clamp(48px,8vh,96px) 0}
.two{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:clamp(24px,3.4vw,64px)}
h2{font:400 clamp(34px,4vw,60px)/1.02 var(--serif);letter-spacing:-.02em;margin:10px 0 18px}
.two p{max-width:34em}
table{width:100%;border-collapse:collapse;font-size:15px}
th{text-align:left;padding:0 12px 10px 0;border-bottom:1px solid var(--ink)}
td{padding:13px 12px 13px 0;border-bottom:1px solid var(--rule);vertical-align:top}
td:first-child{font-weight:600;white-space:nowrap;width:1%}
td .k{color:var(--ink-2)}
.plan{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;margin:0}
.plan dt{font-weight:600}
.plan dd{margin:0}
.num{font:400 28px/1 var(--serif)}
.final{text-align:center}
.final h2{font-size:clamp(44px,5.4vw,84px);margin:10px auto 30px}
.gate{max-width:720px;margin:0 auto;border:1px solid var(--ink);border-radius:50% 50% 14px 14px/170px 170px 14px 14px;padding:64px clamp(20px,5vw,56px) 34px;background:var(--paper-2)}
.gate .knock{max-width:460px;margin:0 auto 22px;opacity:1;transform:none;text-align:left;font-size:15px}
.gate .knock .act{grid-row:auto;border:0;padding:0;text-transform:none;letter-spacing:0;font-size:13px;color:var(--ink-2)}
.gate .cta{justify-content:center}
.gate .msg{text-align:center}
footer{border-top:1px solid var(--rule);padding:22px 0 40px;display:flex;flex-wrap:wrap;gap:12px 28px;color:var(--ink-2);font-size:14px}
footer a{color:var(--ink)}
@media (max-width:999px){.scene,.two{grid-template-columns:1fr}}
@media (max-width:640px){
header nav{gap:14px;font-size:14px}
header .live{display:none}
.call{grid-template-columns:1fr}
.lobby{border-right:0;border-bottom:1px solid var(--rule)}
.grid{padding:10px;gap:8px}
.tile{padding:10px 10px 28px}
.price{font-size:28px}
.ring{width:34px;height:34px;top:9px;right:8px}
.tile:has(.ring) h3{padding-right:38px}
.sw{grid-template-columns:1fr}
.sw ol{grid-row:auto;grid-column:auto;margin-top:6px}
.verdict .big{font-size:34px}
td:first-child{white-space:normal;width:34%}
.gate{border-radius:50% 50% 14px 14px/110px 110px 14px 14px;padding-top:48px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

// Ring for a value out of 10 (the tiles' value score).
const ring = (v: number): string => `<svg class="ring" viewBox="0 0 42 42" aria-label="value ${v} of 10"><circle cx="21" cy="21" r="17" fill="none" stroke="var(--rule)" stroke-width="4"/><circle cx="21" cy="21" r="17" fill="none" stroke="var(--accent)" stroke-width="4" pathLength="100" stroke-dasharray="${v * 10} 100" transform="rotate(-90 21 21)"/><text x="21" y="25" text-anchor="middle">${v}</text></svg>`;

// The lobby as it knocked on prod: [icon, tool, price line]. Every guest was admitted; none was denied.
const KNOCKS: [string, string, string][] = [
  ['🛒', 'Litescrape', '$0.0001 · ~6.2s'], ['💬', 'Simple Free Tools', '$0.0000 · ~5.3s'], ['🛒', 'EveryInfra', '$0.0079 · ~14.9s'],
  ['🔎', 'Exa', '$0.0040 · ~2.5s'], ['⛅', 'Crawl4AI', '$0.0009 · ~2.8s'], ['📍', 'Parallel', '$0.0000 · ~3.3s'],
  ['🛒', 'DataForSEO', '$0.0020 · ~18.6s'], ['🛒', 'MrScraper', '$0.0010 · ~21.0s'],
];

// Client script: the real start logic plus the replay. Plain strings only (no template literals inside).
const JS = `
const gos = [...document.querySelectorAll('.go')];
let msg = document.getElementById('msg');
const say = t => { msg.textContent = t; };
async function start() {
  gos.forEach(b => b.disabled = true); say('Starting…');
  const r = await fetch('api/sessions', { method: 'POST' }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  if (r && r.ok) { location.href = j.url; return; }
  if (r && r.status === 429) {
    say('Limit: too many calls per hour from your address, try again in ' + Math.ceil((j.retryAfter || 3600) / 60) + ' min.'); gos.forEach(b => b.disabled = false); return;
  }
  if (r && r.status === 503) {
    let n = j.retryAfter || 10;
    const tick = () => { if (n <= 0) return start(); say('All rooms are busy, retrying in ' + n-- + ' s'); setTimeout(tick, 1000); };
    return tick();
  }
  say('Something went wrong, try again.'); gos.forEach(b => b.disabled = false);
}
gos.forEach(b => b.onclick = () => { msg = b.closest('.cta').nextElementSibling; start(); });

const $ = s => document.querySelector(s);
const rows = [...document.querySelectorAll('#door .knock')];
const tiles = [...document.querySelectorAll('#grid .tile')];
const steps = [...document.querySelectorAll('#steps li')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let joined = 1, done = false, stage = 0;
const nowStep = n => steps.forEach(li => li.classList.toggle('now', +li.dataset.s === n));
const count = () => { $('#count').textContent = joined + ' in the call'; };
const join = t => { if (tiles[t].classList.contains('on')) return; tiles[t].classList.add('on'); joined++; count(); };
const order = [1, 5, 2, 6, 3, null, 4, null]; // tile that joins on each admit (Parallel and MrScraper feed the cards)
const plan = [
  [0, () => nowStep(1)],
  [200, () => { nowStep(2); $('.ask').classList.add('on'); join(0); }],
  [700, () => { nowStep(3); rows.forEach((r, i) => setTimeout(() => r.classList.add('on'), reduce ? 0 : Math.min(i, 5) * 55)); }],
  ...rows.map((r, i) => [1400 + i * 420, () => {
    r.classList.add('on', 'in'); r.querySelector('.act').textContent = 'In';
    if (order[i] != null) join(order[i]);
  }]),
  [4900, () => { tiles[0].classList.add('done'); $('#paid').textContent = '$0.0069'; $('#tok').textContent = 'PAID · 78458 LLM tokens'; done = true; onScroll(); }],
];
const timers = plan.map(([t, f]) => setTimeout(f, reduce ? 0 : t));
function finish() { if (done) return; timers.forEach(clearTimeout); plan.forEach(([, f]) => f()); }

const setRing = (el, v) => { el.querySelector('circle+circle').setAttribute('stroke-dasharray', v * 10 + ' 100'); el.querySelector('text').textContent = v; el.setAttribute('aria-label', 'value ' + v + ' of 10'); };
const NOTE = ['Scroll: mute a filter, then kick a card.',
  'Muted Reddit complaints. Sony and Bose drop to 6, recomputed with 0 LLM tokens.',
  'Kicked AirPods Max: airpods = null. Bose QC Ultra still wins, $186 saved vs priciest.'];
const later = (f, ms) => reduce ? f() : setTimeout(f, ms);
// Stage 1 = Mute "Reddit complaints", stage 2 = Kick "AirPods Max", exactly as the prod run did.
function go(n) {
  if (n === stage) return;
  const v = $('#verdict'), air = $('#airpods'), muted = n >= 1, kicked = n >= 2, prev = stage;
  stage = n; $('#note').textContent = NOTE[n];
  $('#reddit').classList.toggle('off', muted); $('#reddit em').textContent = muted ? 'OFF' : 'ON';
  setRing($('#sony .ring'), muted ? 6 : 6.3); setRing($('#bose .ring'), muted ? 6 : 6.3);
  $('#tok').textContent = 'PAID · ' + (muted ? '0' : '78458') + ' LLM tokens';
  $('#code').textContent = kicked ? 'airpods = null' : 'verdict = VerdictBanner(@First(board).item + "…';
  $('#clock').textContent = ['01:57', '02:00', '02:14'][n];
  if (kicked && prev < 2) {
    air.classList.add('kicking');
    later(() => { if (stage < 2) return; air.classList.remove('kicking'); air.classList.add('kicked'); v.classList.add('busy'); joined--; count(); }, 420);
    later(() => v.classList.remove('busy'), 1300);
  }
  if (!kicked && prev === 2) { if (air.classList.contains('kicked')) { joined++; count(); } air.classList.remove('kicking', 'kicked'); v.classList.remove('busy'); }
}
function onScroll() {
  const vh = innerHeight, y = innerWidth >= 1000 ? scrollY / vh : 0.6 - $('#grid').getBoundingClientRect().top / vh;
  if (y > 0.1) finish();
  if (done) go(y > 0.24 ? 2 : y > 0.1 ? 1 : 0);
}
addEventListener('scroll', onScroll, { passive: true });
`;

export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CallGrid: your answer is in the call</title>
<meta name="description" content="A video call instead of a chat window: every part of the answer joins the call as its own participant.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Gloock&family=Hanken+Grotesk:wght@400;500;600&display=swap" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<header>
  <a class="mark" href="./">CallGrid</a>
  <span class="live cap"><i></i>Live on Jitsi Meet</span>
  <nav><a href="${VIDEO_URL}">Watch the video</a><a href="${GITHUB_URL}">GitHub</a></nav>
</header>

<section class="hero">
<div class="scene">
  <div class="lede">
    <h1>Your answer<br> is in the call.<br><em>Let it in.</em></h1>
    <p class="sub">CallGrid is a video call instead of a chat window. Type a question into the chat; paid Monid tools knock in the lobby with a price tag. Admit them, and every part of the answer joins the call as its own participant: a chart, a card, a map.</p>
    <div class="cta">
      <button class="go" id="go" type="button">Start my call<span aria-hidden="true">→</span></button>
      <a class="watch" href="${VIDEO_URL}">Watch the video</a>
    </div>
    <p class="msg" id="msg" role="status"></p>
    <p class="fact">Live on a real Jitsi Meet server. The headphone comparison in this replay paid <b>$0.0069</b> in Monid tools and used 78,458 LLM tokens.</p>
    <ol class="steps" id="steps">
      <li data-s="1">Click the button and wait a few seconds.</li>
      <li data-s="2">Ask for something in the chat.</li>
      <li data-s="3"><span>Admit or deny the guests that knock, then mute or kick them.<small id="note">Scroll: mute a filter, then kick a card.</small></span></li>
    </ol>
  </div>

  <div class="call" aria-label="A real CallGrid call, replayed">
    <div class="bar"><span class="room">Cg E 794 Aa</span><span class="cap" id="clock">01:57</span><span class="cap n" id="count">1 in the call</span></div>
    <div class="lobby">
      <p class="ask"><span class="cap">You, in the chat</span>Compare Sony WH-1000XM5, AirPods Max and Bose QC Ultra</p>
      <div class="cap">Lobby · knocking</div>
      <ol class="door" id="door">
${KNOCKS.map(([e, name, p]) => `        <li class="knock"><span class="e">${e}</span><b>${name}</b><span class="p">${p}</span><span class="act">Admit</span></li>`).join('\n')}
      </ol>
    </div>
    <div class="grid" id="grid">
      <div class="tile wide sw">
        <div><h3>Monid Switchboard</h3><div class="big" id="paid">$0.0000</div><div class="paid" id="tok">PAID · waiting for guests</div></div>
        <ol aria-label="Tool calls">
          <li><span>Simple Free Tools</span><span>0 ms</span></li>
          <li><span>DataForSEO</span><span>281 ms</span></li>
          <li><span>Simple Free Tools</span><span>5665 ms</span></li>
          <li><span>Litescrape</span><span>12716 ms</span></li>
          <li><span>Litescrape</span><span>5225 ms</span></li>
          <li><span>+5 more</span><span>$0.0063</span></li>
        </ol>
        <code id="code">verdict = VerdictBanner(@First(board).item + "…</code>
        <span class="tag">Monid Switchboard</span>
      </div>
      <div class="tile" id="sony">
        <h3>Sony WH-1000XM5</h3><div class="price">$215</div>${ring(6.3)}
        <div class="chips"><span class="y">+ Best noise cancelling</span><span class="n">− Case is less portable</span></div>
        <span class="tag">Sony WH-1000XM5</span>
      </div>
      <div class="tile" id="airpods">
        <h3>AirPods Max</h3><div class="price">$285</div>${ring(6)}
        <div class="chips"><span class="y">+ Premium build</span><span class="y">+ Spatial audio</span><span class="n">− Heavy</span><span class="n">− High price</span></div>
        <span class="tag">AirPods Max</span><span class="kick">Kicked<small>AirPods Max left the call: airpods = null.</small></span>
      </div>
      <div class="tile" id="bose">
        <h3>Bose QC Ultra</h3><div class="price">$99</div>${ring(6.3)}
        <div class="chips"><span class="y">+ Comfort</span><span class="y">+ Strong ANC</span><span class="n">− Battery life</span></div>
        <span class="tag">Bose QC Ultra</span>
      </div>
      <div class="tile verdict" id="verdict">
        <h3>Bose QC Ultra wins</h3><div class="big">$186</div><p>saved vs priciest</p><span class="wait">Recomputing…</span>
        <span class="tag">VerdictBanner</span>
      </div>
      <div class="tile flt" id="reddit"><h3>Reddit complaints</h3><span class="tog"></span><em>ON</em><span class="tag">Reddit complaints</span></div>
      <div class="tile flt"><h3>YouTube reviews</h3><span class="tog"></span><em>ON</em><span class="tag">YouTube reviews</span></div>
    </div>
  </div>
</div>
</section>

<section class="sec">
  <div class="two">
    <div>
      <span class="cap">Same call, next question</span>
      <h2>“Plan 3 days in Lisbon under $1,200”</h2>
      <p>The grid clears and new guests knock. Each row here is a participant that joined the call, and what its webcam showed. The UI is written in OpenUI Lang and rendered as the tile’s video.</p>
      <p class="fact">This answer’s Switchboard: <b>$0.0087</b> paid, 38,116 LLM tokens.</p>
    </div>
    <table>
      <thead><tr><th>Participant</th><th>Its webcam shows</th></tr></thead>
      <tbody>
        <tr><td>Lisbon food</td><td>A map: Time Out Market, Taberna Sal Grosso Alfama, Taverna das Marias</td></tr>
        <tr><td>Day plan</td><td><dl class="plan"><dt>10:00</dt><dd>Taberna Sal Grosso Alfama</dd><dt>14:00</dt><dd>Taverna das Marias</dd><dt>19:00</dt><dd>Taberna Sal Grosso Alfama</dd></dl></td></tr>
        <tr><td>Budget</td><td><span class="num">$1,200</span> <span class="k">donut: Flight, Hotel, Day tours</span></td></tr>
        <tr><td>Max temp</td><td><span class="num">17.3°C</span> <span class="k">line chart to 2026-12-22</span></td></tr>
        <tr><td>VerdictBanner</td><td>Lisbon 3-Day Budget Trip: <span class="num">1769</span> <span class="k">estimated total spend</span></td></tr>
        <tr><td>Top rated only</td><td>A filter, switched <b>OFF</b>. Mute it or switch it and the plan recomputes.</td></tr>
      </tbody>
    </table>
  </div>
</section>

<section class="sec final">
  <div class="gate">
    <span class="cap">Your turn at the door</span>
    <h2>Knock, knock.</h2>
    <div class="knock"><span class="e">👤</span><b>You</b><span class="p">Wants to join the call</span><span class="act">a few seconds</span></div>
    <div class="cta"><button class="go" type="button">Let me in<span aria-hidden="true">→</span></button><a class="watch" href="${VIDEO_URL}">Watch the video</a></div>
    <p class="msg" role="status"></p>
  </div>
</section>

<footer>
  <span>CallGrid runs on Jitsi Meet, OpenUI Lang and Monid.</span>
  <a href="${GITHUB_URL}">github.com/nightloom-dev/callgrid</a>
</footer>
</div>
<script>${JS}</script>
</body>
</html>`;
