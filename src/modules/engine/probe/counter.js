/* global document, setInterval */
// Бот-камера: canvas 640x360 со счётчиком кадров, перерисовка 15 Гц.
export function counterCanvas(i) {
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 360;
  const ctx = canvas.getContext('2d');
  let n = 0;
  // setInterval, не rAF: у страницы без фокуса rAF замирает; captureStream сам снимает кадры по изменению холста
  setInterval(() => {
    n++;
    ctx.fillStyle = `hsl(${(n * 7 + i * 40) % 360} 60% 40%)`;
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = '#fff';
    ctx.font = '120px monospace';
    ctx.fillText(`#${i} ${n}`, 40, 200);
    ctx.fillRect((n * 9) % 600, 300, 40, 40);
  }, 1000 / 15);
  return canvas;
}
