import { fmtArea, fmtNum, fmtPrice, itemGeometry, num, polyArea, quoteTotalRows, shapeOutline, shapeSides } from './calc.js?v=17';

const WIDTH = 900;
const MARGIN = 42;
const INSET = 70;
const RIGHT = WIDTH - INSET;
const COLOR = {
  paper: '#f4f0e9', white: '#fffefa', ink: '#292620', muted: '#65594e',
  accent: '#8c461f', line: '#dfd6c9', drawing: '#faf7f1', fill: '#efe4d4',
  signature: '#705749',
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

const DRAW_WIDTH = RIGHT - INSET;
const DRAW_HEIGHT = 280;
const LABEL_HEIGHT = 27;
const SIGNATURE_WIDTH = 242;
const SIGNATURE_HEIGHT = 124;

function signaturePattern(ctx, author) {
  const tile = document.createElement('canvas');
  tile.width = SIGNATURE_WIDTH;
  tile.height = SIGNATURE_HEIGHT;
  const ink = tile.getContext('2d');
  const style = { align: 'center', color: COLOR.signature, max: SIGNATURE_WIDTH - 26 };

  // В каждом втором ряду половинки по краям плитки соединяются при повторении.
  for (const [x, y] of [[SIGNATURE_WIDTH / 2, SIGNATURE_HEIGHT / 4],
    [0, SIGNATURE_HEIGHT * 3 / 4], [SIGNATURE_WIDTH, SIGNATURE_HEIGHT * 3 / 4]]) {
    text(ink, author.name, x, y - 15, { ...style, size: 20, bold: true });
    text(ink, author.phone, x, y + 5, { ...style, size: 17, bold: true });
    text(ink, 'Столярные работы', x, y + 22, { ...style, size: 13 });
  }
  return ctx.createPattern(tile, 'repeat');
}

function watermark(ctx, pattern, height, { outline, shallow = false, detail = false } = {}) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, DRAW_WIDTH, height, 10);
  ctx.clip();
  pattern.setTransform(new DOMMatrix()
    .translate(DRAW_WIDTH / 2, Math.min(DRAW_HEIGHT, height) / 2)
    .rotate(shallow ? -5 : detail ? -12 : -16)
    .translate(-SIGNATURE_WIDTH / 2, -SIGNATURE_HEIGHT / 4));
  ctx.fillStyle = pattern;
  ctx.globalAlpha = detail ? 0.17 : 0.10;
  ctx.fillRect(0, 0, DRAW_WIDTH, height);
  if (outline) {
    // Внутри контура тот же узор заметнее и сохраняется при обрезке по краям изделия.
    ctx.clip(outline);
    ctx.globalAlpha = 0.29;
    ctx.fillRect(0, 0, DRAW_WIDTH, height);
  }
  ctx.restore();
}

function line(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function overlaps(a, b) {
  return a.left < b.right + 5 && a.right + 5 > b.left && a.top < b.bottom + 5 && a.bottom + 5 > b.top;
}

function segmentHitsBox(a, b, rect) {
  let start = 0, end = 1;
  for (const [axis, min, max] of [['x', rect.left, rect.right], ['y', rect.top, rect.bottom]]) {
    const delta = b[axis] - a[axis];
    if (!delta) {
      if (a[axis] < min || a[axis] > max) return false;
      continue;
    }
    const t1 = (min - a[axis]) / delta, t2 = (max - a[axis]) / delta;
    start = Math.max(start, Math.min(t1, t2));
    end = Math.min(end, Math.max(t1, t2));
    if (start > end) return false;
  }
  return true;
}

function segmentsCross(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function dimensionAt(edge, center) {
  const { anchor, width } = edge;
  const dx = anchor.x - center.x, dy = anchor.y - center.y;
  const t = Math.min(width / (2 * Math.abs(dx)), LABEL_HEIGHT / (2 * Math.abs(dy)));
  return {
    ...edge, center, end: { x: center.x + dx * t, y: center.y + dy * t },
    bounds: { left: center.x - width / 2, right: center.x + width / 2,
      top: center.y - LABEL_HEIGHT / 2, bottom: center.y + LABEL_HEIGHT / 2 },
  };
}

/** Подпись и её выноска занимают свободное место рядом с серединой грани. */
export function layoutQuoteDimensions(points, sizes, measure, { open = false, sign = Math.sign(polyArea(points)) } = {}) {
  const edges = (open ? points.slice(0, -1) : points).map((a, i) => {
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    return { a, b, i, dx, dy, length };
  });
  const labels = [];
  const deferred = [];
  const dimensionEdges = edges.filter(({ length, i }) => length > 0 && sizes[i]?.len > 0);
  dimensionEdges.sort((a, b) => b.length - a.length);
  for (const edge of dimensionEdges) {
    const { a, b, i, dx, dy, length } = edge;
    const label = fmtNum(sizes[i].len, 2);
    const width = Math.min(DRAW_WIDTH - 20, measure(label) + 14);
    const anchor = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dimension = { i, label, width, anchor, on: sizes[i].on };
    const nx = sign * dy / length, ny = -sign * dx / length;
    const clearance = Math.abs(nx) * width / 2 + Math.abs(ny) * LABEL_HEIGHT / 2 + 11;
    const distances = [0, 15, 32, 54, 80, 115].flatMap((offset) => {
      const distance = clearance + offset;
      return open ? [distance, -distance] : [distance];
    });
    let placed;
    for (const distance of distances) {
      for (const shift of [0, -16, 16, -33, 33, -55, 55, -82, 82]) {
        const center = { x: anchor.x + nx * distance + dx / length * shift,
          y: anchor.y + ny * distance + dy / length * shift };
        const candidate = dimensionAt(dimension, center);
        const { bounds, end } = candidate;
        if (bounds.left < 8 || bounds.right > DRAW_WIDTH - 8 || bounds.top < 8 || bounds.bottom > DRAW_HEIGHT - 8) continue;
        if (edges.some((other) => segmentHitsBox(other.a, other.b, bounds) ||
            (other.i !== i && segmentsCross(anchor, end, other.a, other.b)))) continue;
        if (labels.some((other) => overlaps(bounds, other.bounds) || segmentHitsBox(anchor, end, other.bounds) ||
            segmentHitsBox(other.anchor, other.end, bounds) || segmentsCross(anchor, end, other.anchor, other.end))) continue;
        placed = candidate;
        break;
      }
      if (placed) break;
    }
    if (placed) labels.push(placed);
    else deferred.push(dimension);
  }

  // Для тесных вырезов разводим выноски веером внутри того же чертежа.
  const rows = [];
  deferred.sort((a, b) => a.anchor.x - b.anchor.x || a.anchor.y - b.anchor.y);
  for (const dimension of deferred) {
    let row = rows.at(-1);
    if (!row || row.width + dimension.width + 20 * (row.items.length + 2) > DRAW_WIDTH) {
      row = { width: 0, items: [] };
      rows.push(row);
    }
    row.items.push(dimension);
    row.width += dimension.width;
  }
  let height = DRAW_HEIGHT;
  for (const { width, items } of rows) {
    const gap = (DRAW_WIDTH - width) / (items.length + 1);
    let x = gap;
    for (const item of items) {
      labels.push({ ...dimensionAt(item, { x: x + item.width / 2, y: height + 18 }), dashed: true });
      x += item.width + gap;
    }
    height += LABEL_HEIGHT + 10;
  }
  return { labels, height };
}

function boundsOf(points) {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
  return { left, top, width, height };
}

/** Общий масштаб основных видов. Увеличенные фрагменты масштабируются отдельно. */
export function quoteDrawingScale(items, outlines) {
  const sizes = items.map((item, i) => {
    if (item.shape === 'circle') {
      const diameter = num(item.d);
      return diameter > 0 ? 170 / diameter : Infinity;
    }
    if (!outlines[i].valid) return Infinity;
    const { width, height } = boundsOf(outlines[i].pts);
    return Math.min(570 / width, 154 / height);
  });
  return Math.min(Infinity, ...sizes);
}

function frame(points, scale) {
  const { left, top, width, height } = boundsOf(points);
  return { width: width * scale, depth: height * scale, points: points.map((p) => ({
    x: DRAW_WIDTH / 2 + (p.x - left - width / 2) * scale,
    y: DRAW_HEIGHT / 2 + (p.y - top - height / 2) * scale,
  })) };
}

/** Увеличиваем соседние короткие грани, когда на общем виде они почти сливаются. */
export function quoteDetailRuns(points) {
  const short = points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    const length = Math.hypot(p.x - q.x, p.y - q.y);
    return length > 0 && length < 22;
  });
  const start = short.indexOf(false);
  if (start < 0) return [];
  const runs = [];
  let run = [];
  for (let j = 1; j <= short.length; j += 1) {
    const i = (start + j) % short.length;
    if (short[i]) run.push(i);
    else {
      if (run.length > 1) runs.push(run);
      run = [];
    }
  }
  return runs;
}

function prepareDrawing(ctx, item, outline, sides, scale) {
  if (item.shape === 'circle' && num(item.d) > 0) {
    const diameter = num(item.d) * scale;
    return { points: [], labels: [], details: [], height: DRAW_HEIGHT, depth: diameter, radius: diameter / 2 };
  }
  if (!outline.valid) return { points: [], labels: [], details: [], height: item.shape === 'custom' ? 152 : DRAW_HEIGHT };
  const base = frame(outline.pts, scale);
  const { points } = base;
  const sizes = item.shape === 'rect' ? sides.slice(0, 2) : sides;
  ctx.font = '700 23px system-ui, sans-serif';
  const measure = (label) => ctx.measureText(label).width;
  const sign = Math.sign(polyArea(points));
  const runs = item.shape === 'poly' ? quoteDetailRuns(points) : [];
  const details = runs.map((run) => {
    const vertices = [...run, (run.at(-1) + 1) % points.length].map((i) => points[i]);
    const { width, height } = boundsOf(vertices);
    const detail = frame(vertices, Math.min(400 / width, 140 / height));
    const sizes = run.map((i) => sides[i]);
    return { ...detail, sizes, vertices, ...layoutQuoteDimensions(detail.points, sizes, measure, { open: true, sign }) };
  });
  const enlarged = new Set(runs.flat());
  const main = layoutQuoteDimensions(points, sizes.map((size, i) => enlarged.has(i) ? null : size), measure);
  return { ...base, labels: main.labels, details, mainHeight: main.height,
    height: main.height + details.reduce((sum, detail) => sum + 30 + detail.height, 0) };
}

function axisDimension(ctx, cx, cy, radius, label) {
  ctx.strokeStyle = COLOR.muted;
  ctx.lineWidth = 1.5;
  line(ctx, { x: cx - radius, y: cy }, { x: cx + radius, y: cy });
  for (const x of [cx - radius, cx + radius]) line(ctx, { x: x - 4, y: cy + 5 }, { x: x + 4, y: cy - 5 });
  const labelY = cy - 18;
  box(ctx, cx - 64, labelY - 13, 128, 26, COLOR.white, 6);
  text(ctx, label, cx, labelY, { size: 23, bold: true, align: 'center', max: 120 });
}

function drawDimensionLeaders(ctx, labels) {
  for (const { anchor, end, on, dashed } of labels) {
    const color = on ? COLOR.accent : COLOR.muted;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = color;
    ctx.setLineDash(dashed ? [4, 4] : []);
    line(ctx, anchor, end);
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.setLineDash([]);
}

function drawDimensionLabels(ctx, labels) {
  for (const { bounds, center, width, label, on } of labels) {
    box(ctx, bounds.left, bounds.top, width, LABEL_HEIGHT, COLOR.white, 6);
    text(ctx, label, center.x, center.y, { size: 23, bold: true, align: 'center',
      color: on ? COLOR.accent : COLOR.ink, max: width - 10 });
  }
}

function drawDetails(ctx, details, top, pattern) {
  details.forEach(({ points, vertices, sizes, labels, height }, i) => {
    const xs = vertices.map((p) => p.x), ys = vertices.map((p) => p.y);
    const left = Math.min(...xs) - 7, y = Math.min(...ys) - 7;
    ctx.strokeStyle = COLOR.accent;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(left, y, Math.max(...xs) - left + 7, Math.max(...ys) - y + 7);
    ctx.setLineDash([]);
    if (details.length > 1) text(ctx, String(i + 1), left, y - 10, { size: 15, bold: true, color: COLOR.accent });
    ctx.save();
    ctx.translate(0, top);
    ctx.strokeStyle = COLOR.line;
    line(ctx, { x: 18, y: 0 }, { x: DRAW_WIDTH - 18, y: 0 });
    text(ctx, details.length > 1 ? `Увеличенный фрагмент ${i + 1}` : 'Увеличенный фрагмент',
      18, 19, { size: 21, color: COLOR.muted });
    ctx.translate(0, 30);
    sizes.forEach((side, j) => {
      ctx.strokeStyle = side.on ? COLOR.accent : COLOR.muted;
      ctx.lineWidth = side.on ? 5 : 2;
      line(ctx, points[j], points[j + 1]);
    });
    drawDimensionLeaders(ctx, labels);
    watermark(ctx, pattern, height, { detail: true });
    drawDimensionLabels(ctx, labels);
    ctx.restore();
    top += height + 30;
  });
}

function drawing(ctx, item, sides, layout, y, pattern) {
  const cx = DRAW_WIDTH / 2, cy = DRAW_HEIGHT / 2;
  const circle = item.shape === 'circle' && num(item.d) > 0;
  const { points, labels, details, height, mainHeight, width, depth, radius } = layout;
  ctx.save();
  ctx.translate(INSET, y);
  box(ctx, 0, 0, DRAW_WIDTH, height, COLOR.drawing, 10);
  const path = new Path2D();
  if (circle) path.arc(cx, cy, radius, 0, Math.PI * 2);
  else if (points.length) {
    points.forEach((p, i) => { if (i) path.lineTo(p.x, p.y); else path.moveTo(p.x, p.y); });
    path.closePath();
  }
  ctx.fillStyle = COLOR.fill;
  ctx.fill(path);
  const axis = circle || (item.shape === 'trap' && !item.four && points.length);
  ctx.strokeStyle = circle && sides[0].on ? COLOR.accent : COLOR.muted;
  ctx.lineWidth = circle && sides[0].on ? 5 : 2;
  ctx.stroke(path);
  points.forEach((p, i) => {
    if (!sides[i]?.on) return;
    ctx.lineWidth = 5;
    ctx.strokeStyle = COLOR.accent;
    line(ctx, p, points[(i + 1) % points.length]);
  });
  drawDimensionLeaders(ctx, labels);
  watermark(ctx, pattern, mainHeight ?? height, {
    outline: circle || points.length ? path : null, shallow: depth < 66,
  });
  if (circle) axisDimension(ctx, cx, cy, radius, `⌀ ${fmtNum(item.d)}`);
  else if (!points.length) text(ctx, 'Размеры контура не заданы', cx, height / 2 + 30,
    { size: 21, color: COLOR.muted, align: 'center' });
  else {
    if (axis) axisDimension(ctx, cx, cy, width / 2, `Длина ${fmtNum(item.h)}`);
    drawDetails(ctx, details, mainHeight, pattern);
    drawDimensionLabels(ctx, labels);
  }
  ctx.restore();
}

export function renderQuotePng(quote, currency, author) {
  const totalRows = quoteTotalRows(quote);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const items = quote.rows.map(({ item }) => item);
  const outlines = items.map(shapeOutline);
  const drawingScale = quoteDrawingScale(items, outlines);
  const rows = quote.rows.map((row, i) => {
    const { item } = row;
    const sides = shapeSides(item);
    const layout = prepareDrawing(ctx, item, outlines[i], sides, drawingScale);
    return { ...row, sides, layout, height: layout.height + 163 };
  });
  const verticalMargin = 20;
  const totalsY = verticalMargin + rows.reduce((height, row) => height + row.height + 16, 0);
  const totalHeight = 103 + totalRows.length * 54;
  const height = totalsY + totalHeight + verticalMargin;
  const scale = Math.min(1, 15000 / height, Math.sqrt(14000000 / (WIDTH * height)));
  canvas.width = Math.ceil(WIDTH * scale);
  canvas.height = Math.ceil(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = COLOR.paper;
  ctx.fillRect(0, 0, WIDTH, height);
  const pattern = signaturePattern(ctx, author);

  const oilX = 570;
  const prices = (price, y, { bold = true, color = COLOR.ink } = {}) => {
    for (const [coat, x] of [['oil', oilX], ['lacquer', RIGHT]]) {
      const value = price[coat];
      text(ctx, fmtPrice(value, currency).replace(/^-/, '−'), x, y,
        { color, bold, align: 'right', size: 30, max: 232 });
    }
  };
  const columns = (y) => {
    text(ctx, 'Масло-воск', oilX, y, { size: 20, color: COLOR.muted, align: 'right' });
    text(ctx, 'Лак', RIGHT, y, { size: 20, color: COLOR.muted, align: 'right' });
  };

  let y = verticalMargin;
  for (const row of rows) {
    const { item, qty, area, name, price, sides, layout, height } = row;
    box(ctx, MARGIN, y, WIDTH - MARGIN * 2, height, COLOR.white);
    text(ctx, name, INSET, y + 35, { size: 34, bold: true, max: RIGHT - INSET });
    const meta = [`${fmtNum(qty)} шт.`, `${fmtArea(area)} м²`];
    if (layout.points.length || layout.radius) {
      meta.push(quote.rows.length > 1 ? 'мм · общий масштаб' : 'размеры в мм');
    }
    if (item.bothSides) meta.push('две стороны');
    if (itemGeometry(item).edge > 0) meta.push(`торцы ${fmtNum(item.thickness)} мм`);
    text(ctx, meta.filter(Boolean).join(' · '), INSET, y + 73,
      { size: 21, color: COLOR.muted, max: RIGHT - INSET });
    drawing(ctx, item, sides, layout, y + 95, pattern);
    columns(y + height - 46);
    prices(price, y + height - 20);
    y += height + 16;
  }

  box(ctx, MARGIN, totalsY, WIDTH - MARGIN * 2, totalHeight, COLOR.white);
  columns(totalsY + 36);
  totalRows.forEach(({ id, label, method, price }, i) => {
    const rowY = totalsY + 98 + i * 54;
    const saving = id === 'saving';
    const color = saving ? COLOR.accent : COLOR.ink;
    rule(ctx, rowY - 27);
    text(ctx, label, INSET, rowY - (method ? 8 : 0),
      { size: 24, bold: !saving, max: 264, color });
    if (method) text(ctx, method, INSET, rowY + 14, { size: 17, color: COLOR.muted, max: 264 });
    prices(price, rowY, { bold: !saving, color });
  });

  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error('Не удалось создать PNG'));
  }, 'image/png'));
}
