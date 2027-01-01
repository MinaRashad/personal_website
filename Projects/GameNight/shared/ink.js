// Drawing lines, the same on phones and TV. A stroke is {c: color, w: width, p: [x, y, x, y...]}, 0 to 1000.
const INK = ["#1b1b1b", "#e5322d", "#1f6fe0", "#1f9d45", "#ffc400", "#8b5a2b", "#ff8ab5", "#ffffff"], WIDE = [7, 18, 60];
function drawStroke(g, size, s, from = 0) {
  const k = size / 1000, p = s.p; if (p.length < 2) return;
  g.strokeStyle = g.fillStyle = INK[s.c]; g.lineWidth = WIDE[s.w] * k; g.lineCap = g.lineJoin = "round";
  if (p.length === 2) { g.beginPath(); g.arc(p[0] * k, p[1] * k, g.lineWidth / 2, 0, 7); g.fill(); return; }
  const i = Math.max(0, from - 4); g.beginPath(); g.moveTo(p[i] * k, p[i + 1] * k);
  for (let j = i + 2; j < p.length; j += 2) g.lineTo(p[j] * k, p[j + 1] * k);
  g.stroke();
}
function drawAll(g, size, strokes) { g.fillStyle = "#fff"; g.fillRect(0, 0, size, size); for (const s of strokes) drawStroke(g, size, s); }
