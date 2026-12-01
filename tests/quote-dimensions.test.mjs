import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutQuoteDimensions, quoteDetailRuns } from '../js/quote-image.js';

function layout(vertices, values) {
  const width = Math.max(...vertices.map(([x]) => x));
  const depth = Math.max(...vertices.map(([, y]) => y));
  const scale = Math.min(570 / width, 154 / depth);
  return layoutQuoteDimensions(vertices.map(([x, y]) => ({
    x: 380 + (x - width / 2) * scale, y: 140 + (y - depth / 2) * scale,
  })), values.map((len) => ({ len })), (label) => label.length * 13);
}

function assertClear({ labels, height }, values) {
  assert.deepEqual(labels.toSorted((a, b) => a.i - b.i).map(({ label }) => Number(label.replace(/\s/g, '').replace(',', '.'))), values);
  for (const [i, { bounds: a }] of labels.entries()) {
    assert.ok(a.left >= 8 && a.right <= 752 && a.top >= 8 && a.bottom < height);
    for (const { bounds: b } of labels.slice(i + 1)) {
      assert.ok(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
    }
  }
}

test('Шесть размеров ступенчатой столешницы располагаются возле своих граней', () => {
  const values = [340, 750, 270, 2820, 610, 3570];
  const result = layout([[0, 610], [0, 270], [750, 270], [750, 0], [3570, 0], [3570, 610]], values);
  assertClear(result, values);
  assert.ok(result.labels.every(({ dashed }) => !dashed));
});

test('Выноски коротких граней выреза помещаются в чертёж без наложения подписей', () => {
  const values = [1700, 600, 660, 10, 10, 10, 10, 20, 1020, 600];
  const result = layout([[0, 0], [1700, 0], [1700, 600], [1040, 600], [1040, 590], [1030, 590],
    [1030, 580], [1020, 580], [1020, 600], [0, 600]], values);
  assertClear(result, values);
  assert.ok(result.labels.some(({ dashed }) => dashed));
});

test('Увеличенный фрагмент включает соседние короткие грани через точку замыкания', () => {
  const points = [[90, 90], [103, 90], [103, 180], [70, 180], [70, 80], [90, 80]].map(([x, y]) => ({ x, y }));
  assert.deepEqual(quoteDetailRuns(points), [[4, 5, 0]]);
  const zoom = [4, 5, 0, 1].map((i) => ({ x: 380 + (points[i].x - 85) * 8, y: 140 + (points[i].y - 85) * 8 }));
  const values = [20, 10, 13];
  assertClear(layoutQuoteDimensions(zoom, values.map((len) => ({ len })), (label) => label.length * 13, { open: true, sign: 1 }), values);
});
