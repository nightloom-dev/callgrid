/* global document, setInterval */
// Bot camera (anim=true - tiles like the real renderer, S8): 640x360 canvas with a frame counter, redrawn at 15 Hz.
export function counterCanvas(i, anim = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 360;
  const ctx = canvas.getContext('2d');
  let n = 0;
  // setInterval, not rAF: rAF freezes on an unfocused page; captureStream grabs frames whenever the canvas changes
  setInterval(() => {
    n++;
    if (anim) return drawTiles(ctx, n, i);
    ctx.fillStyle = `hsl(${(n * 7 + i * 40) % 360} 60% 40%)`;
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = '#fff';
    ctx.font = '120px monospace';
    ctx.fillText(`#${i} ${n}`, 40, 200);
    ctx.fillRect((n * 9) % 600, 300, 40, 40);
  }, 1000 / 15);
  return canvas;
}

// Animation: like the real engine renderer - a 3x2 grid of tiles with gradient, shadow, text and bars,
// values tween (easeInOut) to a new target every ~2 s, plus a moving marker: the frame always changes.
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const tiles = (seed) => Array.from({ length: 6 }, (_, k) => ({ from: [0, 0, 0], to: [0, 0, 0], t0: -1e9, k, seed }));
const states = new Map();
function drawTiles(ctx, n, bot) {
  const ts = states.get(bot) ?? (states.set(bot, tiles(bot)), states.get(bot));
  const now = n * (1000 / 15);
  ctx.fillStyle = '#10141c';
  ctx.fillRect(0, 0, 640, 360);
  for (const t of ts) {
    if (now - t.t0 > 2000 + t.k * 150) {
      t.from = t.to;
      t.to = [Math.random(), Math.random(), Math.random()];
      t.t0 = now;
    }
    const e = ease(Math.min(1, (now - t.t0) / 800));
    const x = 10 + (t.k % 3) * 210, y = 10 + Math.floor(t.k / 3) * 175;
    const g = ctx.createLinearGradient(x, y, x, y + 165);
    g.addColorStop(0, `hsl(${(t.k * 50 + n) % 360} 50% 30%)`);
    g.addColorStop(1, '#1b2230');
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x, y, 200, 165, 12);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = '600 18px sans-serif';
    ctx.fillText(`Tile ${bot}.${t.k} ${(t.from[0] + (t.to[0] - t.from[0]) * e).toFixed(3)}`, x + 12, y + 28);
    for (let b = 0; b < 3; b++) {
      const v = t.from[b] + (t.to[b] - t.from[b]) * e;
      ctx.fillStyle = '#2d3648';
      ctx.fillRect(x + 12, y + 50 + b * 36, 176, 22);
      ctx.fillStyle = `hsl(${120 + b * 80} 70% 55%)`;
      ctx.fillRect(x + 12, y + 50 + b * 36, 176 * v, 22);
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + ((n * 3 + t.k * 30) % 190), y + 156, 8, 6);
  }
}
