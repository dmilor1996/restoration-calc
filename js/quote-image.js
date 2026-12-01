import { fmtArea, fmtNum, fmtPrice, itemGeometry, num, shapeOutline, shapeSides } from './calc.js?v=12';

const WIDTH = 900;
const MARGIN = 42;
const INSET = 70;
const RIGHT = WIDTH - INSET;
const COLOR = {
  paper: '#f4f0e9', white: '#fffefa', ink: '#292620', muted: '#65594e',
  accent: '#8c461f', line: '#dfd6c9', drawing: '#faf7f1', fill: '#efe4d4',
};

function text(ctx, value, x, y, { size = 24, bold = false, color = COLOR.ink, align = 'left', max } = {}) {
  ctx.font = `${bold ? 700 : 400} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (max) ctx.fillText(value, x, y, max);
  else ctx.fillText(value, x, y);
}

function box(ctx, x, y, w, h, color, radius = 16) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = color;
  ctx.fill();
}

function rule(ctx, y) {
  ctx.fillStyle = COLOR.line;
  ctx.fillRect(INSET, y, RIGHT - INSET, 2);
}

function watermark(ctx, x, y, author, width, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = 0.31;
  const max = Math.min(340, Math.max(130, width - 18));
  const style = { bold: true, color: COLOR.muted, align: 'center', max };
  text(ctx, author.name, 0, -10, { ...style, size: 25 });
  text(ctx, `${author.phone} · Столярные работы`, 0, 13, { ...style, size: 19 });
  ctx.restore();
}

function drawing(ctx, item, sides, outline, y, author) {
  const cx = WIDTH / 2;
  const cy = y + 104;
  box(ctx, INSET, y, RIGHT - INSET, 208, COLOR.drawing, 10);

  const circle = item.shape === 'circle' && num(item.d) > 0;
  const points = outline.pts;
  const path = new Path2D();
  let screen = [];
  let markWidth = circle ? 155 : 340;
  let markAngle = -0.15;
  if (circle) path.arc(cx, cy, 70, 0, Math.PI * 2);
  else if (outline.valid) {
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const left = Math.min(...xs), top = Math.min(...ys);
    const w = Math.max(...xs) - left, h = Math.max(...ys) - top;
    const scale = Math.min(640 / w, 144 / h);
    markWidth = w * scale;
    if (h * scale < 70) markAngle = 0;
    screen = points.map((p) => ({ x: cx + (p.x - left - w / 2) * scale, y: cy + (p.y - top - h / 2) * scale }));
    screen.forEach((p, i) => { if (i) path.lineTo(p.x, p.y); else path.moveTo(p.x, p.y); });
    path.closePath();
  }
  ctx.fillStyle = COLOR.fill;
  ctx.fill(path);
  watermark(ctx, cx, cy + (circle ? 30 : 0), author, markWidth, markAngle);
  ctx.strokeStyle = circle && sides[0].on ? COLOR.accent : COLOR.muted;
  ctx.lineWidth = circle && sides[0].on ? 5 : 2;
  ctx.stroke(path);

  if (circle) {
    text(ctx, `⌀ ${fmtNum(item.d)} мм`, cx, cy - 9, { bold: true, align: 'center' });
    return;
  }
  if (!screen.length) {
    text(ctx, 'Размеры контура не заданы', cx, cy + 40, { size: 21, color: COLOR.muted, align: 'center' });
    return;
  }
  screen.forEach((p, i) => {
    if (!sides[i]?.on) return;
    const next = screen[(i + 1) % screen.length];
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(next.x, next.y);
    ctx.lineWidth = 5;
    ctx.strokeStyle = COLOR.accent;
    ctx.stroke();
  });
  if (item.shape === 'rect') {
    text(ctx, fmtNum(item.l), cx, screen[0].y - 16, { size: 20, align: 'center' });
    text(ctx, fmtNum(item.w), screen[1].x + 12, cy, { size: 20, max: 56 });
    return;
  }
  screen.forEach((p, i) => {
    const number = String(i + 1);
    const radius = number.length > 1 ? 14 : 11;
    box(ctx, p.x - radius, p.y - 11, radius * 2, 22, COLOR.white, 8);
    text(ctx, number, p.x, p.y, { size: 15, bold: true, align: 'center' });
  });
}

export function renderQuotePng(quote, currency, author) {
  const discounted = quote.hasDiscount;
  const rows = quote.rows.map((row) => {
    const { item } = row;
    const sides = shapeSides(item);
    const outline = shapeOutline(item);
    const numbered = outline.valid && ['poly', 'trap'].includes(item.shape);
    const legend = numbered ? sides : [];
    return { ...row, sides, outline, legend, height: 358 + Math.ceil(legend.length / 4) * 33 };
  });
  const totalsY = 138 + rows.reduce((height, row) => height + row.height + 16, 0);
  const totalHeight = discounted ? 210 : 157;
  const height = totalsY + totalHeight + 110;
  const scale = Math.min(1, 15000 / height, Math.sqrt(14000000 / (WIDTH * height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(WIDTH * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = COLOR.paper;
  ctx.fillRect(0, 0, WIDTH, height);
  text(ctx, 'Столярные работы', MARGIN, 43, { size: 24, color: COLOR.accent });
  text(ctx, 'Расчёт стоимости', MARGIN, 90, { size: 46, bold: true });

  const oilX = 570;
  const prices = (price, y, { bold = true, color = COLOR.ink, minus = false } = {}) => {
    for (const [coat, x] of [['oil', oilX], ['lacquer', RIGHT]]) {
      const value = price[coat];
      text(ctx, (minus && value ? '−' : '') + fmtPrice(value, currency), x, y,
        { color, bold, align: 'right', size: 30, max: 232 });
    }
  };
  const columns = (y) => {
    text(ctx, 'Масло-воск', oilX, y, { size: 20, color: COLOR.muted, align: 'right' });
    text(ctx, 'Лак', RIGHT, y, { size: 20, color: COLOR.muted, align: 'right' });
  };

  let y = 138;
  for (const row of rows) {
    const { item, qty, area, name, price, sides, outline, legend, height } = row;
    box(ctx, MARGIN, y, WIDTH - MARGIN * 2, height, COLOR.white);
    text(ctx, name, INSET, y + 35, { size: 34, bold: true, max: RIGHT - INSET });
    const dimensions = item.shape === 'rect' ? `${fmtNum(item.l)} × ${fmtNum(item.w)} мм` :
      item.shape === 'trap' && !item.four ? `Параллельные стороны ${fmtNum(item.a)} и ${fmtNum(item.b)} мм · высота ${fmtNum(item.h)} мм` : '';
    const meta = [`${fmtNum(qty)} шт.`, `${fmtArea(area)} м²`, dimensions];
    if (item.bothSides) meta.push('две стороны');
    if (itemGeometry(item).edge > 0) meta.push(`торцы ${fmtNum(item.thickness)} мм`);
    text(ctx, meta.filter(Boolean).join(' · '), INSET, y + 73,
      { size: 21, color: COLOR.muted, max: RIGHT - INSET });
    drawing(ctx, item, sides, outline, y + 95, author);
    legend.forEach((side, i) => {
      const label = `${i + 1}–${(i + 1) % legend.length + 1}  ${fmtNum(side.len, 1)} мм`;
      text(ctx, label, INSET + (i % 4) * 193, y + 322 + Math.floor(i / 4) * 33,
        { size: 20, color: side.on ? COLOR.accent : COLOR.muted, max: 180 });
    });
    columns(y + height - 46);
    prices(price, y + height - 20);
    y += height + 16;
  }

  box(ctx, MARGIN, totalsY, WIDTH - MARGIN * 2, totalHeight, COLOR.white);
  columns(totalsY + 36);
  if (discounted) {
    text(ctx, 'Скидка', INSET, totalsY + 84, { color: COLOR.accent });
    prices({ oil: quote.price.oil.discount, lacquer: quote.price.lacquer.discount }, totalsY + 84,
      { color: COLOR.accent, minus: true, bold: false });
  }
  const finalY = totalsY + (discounted ? 152 : 100);
  rule(ctx, finalY - 30);
  text(ctx, discounted ? 'Итого со скидкой' : 'Итого', INSET, finalY, { size: 28, bold: true, max: 265 });
  prices({ oil: quote.price.oil.final, lacquer: quote.price.lacquer.final }, finalY);
  text(ctx, author.name, MARGIN, height - 59, { size: 26, bold: true, max: 500 });
  text(ctx, author.phone, WIDTH - MARGIN, height - 59, { size: 25, align: 'right', max: 280 });
  text(ctx, 'Столярные работы', MARGIN, height - 28, { size: 20, color: COLOR.muted });

  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error('Не удалось создать PNG'));
  }, 'image/png'));
}
