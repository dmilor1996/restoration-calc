import test from 'node:test';
import assert from 'node:assert/strict';
import {
  num, itemGeometry, faceArea, shapeSides, shapeOutline, polyArea, setSideLength, measurePolySide, measuredSideError, clearPolyMeasurements, setPolyMeasurement, fitMeasuredPolygon, offsetLPolygon, solveOrthogonalPolygon, orthogonalGeometry,
  calcTotals, calcCost, calcQuote, quoteText, quoteTotalRows, materialCostPerM2, factSummary, aggregateStats, sandHours, upsertRecent, roundDir, pickTier, tierLabel, roundTo, renderTemplate, templateVars, usedKeys, plural,
} from '../js/calc.js';
import { defaultSettings, defaultDraft, newItem, normalizeDraft, normalizeSettings, DEFAULT_TEMPLATES } from '../js/defaults.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const item = (shape, props) => ({ ...newItem('surfaces', shape, defaultSettings()), ...props });
const draftWith = (surfaces, stairs = []) => ({ ...defaultDraft(defaultSettings()), surfaces, stairs, mode: surfaces.length || !stairs.length ? 'surfaces' : 'stairs' });

test('Варианты цены учитывают скидку до расчёта НПД и показываются по выбору', () => {
  const draft = defaultDraft(defaultSettings());
  draft.surfaces[0] = { ...draft.surfaces[0], l: 2100, w: 990 };
  draft.manual = { oil: 126000, lacquer: 153000 };
  draft.discount = { unit: 'percent', value: 20 };
  const totals = calcTotals(draft, defaultSettings());
  const quote = calcQuote(draft, totals, () => 'Столешница');
  assert.deepEqual(quoteTotalRows(quote).map(({ id }) => id), ['saving', 'discount']);
  const all = { ...quote, selectedTotals: ['base', 'discount', 'individual', 'business'] };
  assert.deepEqual(quoteTotalRows(all).map(({ id, price }) => [id, price.oil, price.lacquer]), [
    ['base', 126000, 153000], ['saving', -25200, -30600], ['discount', 100800, 122400],
    ['individual', 105000, 127500], ['business', 107235, 130213],
  ]);
  const business = { ...quote, selectedTotals: ['business'] };
  assert.match(quoteText(business, '₽'), /Оплата по счёту/i);
  assert.doesNotMatch(quoteText(business, '₽'), /К оплате физлицом|Итого без скидки|Итого со скидкой/);
  assert.deepEqual(quoteTotalRows({ ...quote, hasDiscount: false, selectedTotals: ['discount'] }).map(({ id }) => id), ['base']);
});

test('Разбивка учитывает количество, ручной итог и скидку, суммы сходятся до рубля', () => {
  const settings = defaultSettings();
  const draft = draftWith([
    item('rect', { l: 2000, w: 600, name: 'Столешница' }),
    item('rect', { l: 1000, w: 300, qty: 2, name: 'Подоконник' }),
  ]);
  draft.manual.oil = '21001';
  draft.discount = { unit: 'percent', value: '10' };
  const totals = calcTotals(draft, settings);
  const quote = calcQuote(draft, totals, () => 'Изделие');
  assert.deepEqual(quote.rows.map(({ name, qty, price }) => [name, qty, price.oil]), [
    ['Столешница', 1, 14001], ['Подоконник', 2, 7000],
  ]);
  assert.deepEqual([totals.price.oil.gross, totals.price.oil.discount, totals.price.oil.final], [21001, 2100, 18901]);
  assert.equal(quote.rows.reduce((sum, row) => sum + row.price.lacquer, 0), totals.price.lacquer.gross);
  assert.match(quoteText(quote, '₽'), /Подоконник \(2 шт\.\)[\s\S]*Скидка[\s\S]*Итого со скидкой/);
  assert.doesNotMatch(quoteText(quote, '₽', false), /Итого/);
  assert.equal(templateVars(totals, settings)['масло'].replace(/\s/g, ''), '18901₽');

  draft.discount = { unit: 'rub', value: '25000' };
  const fixed = calcTotals(draft, settings);
  assert.equal(fixed.price.oil.final, 0);
  assert.equal(fixed.price.lacquer.final, totals.price.lacquer.gross - 25000);
  draft.surfaces.push(item('rect', { l: 1000 }));
  assert.equal(calcQuote(draft, fixed, () => 'Изделие').incomplete, true);
});

test('num: разбор ввода', () => {
  assert.equal(num('2 000'), 2000);
  assert.equal(num('1,5'), 1.5);
  assert.equal(num(''), 0);
  assert.equal(num('abc'), 0);
});

test('Цены изделий округляются до тысяч, а мелкие позиции сохраняют свою цену', () => {
  const settings = defaultSettings();
  const draft = draftWith([29580, 8882, 20538].map((area) => item('custom', { area })));
  draft.round.step = 1000;
  draft.manual = { oil: 59000, lacquer: 72000 };
  const breakdown = () => calcQuote(draft, calcTotals(draft, settings), () => 'Изделие').rows.map((row) => row.price);
  assert.deepEqual(breakdown(), [
    { oil: 30000, lacquer: 36000 }, { oil: 9000, lacquer: 11000 }, { oil: 20000, lacquer: 25000 },
  ]);
  draft.surfaces.push(item('custom', { area: 80 }));
  draft.manual.oil = 59053;
  const fine = breakdown();
  assert.ok(fine.at(-1).oil > 0);
  assert.equal(fine.reduce((sum, price) => sum + price.oil, 0), 59053);
  assert.equal(fine.filter((price) => price.oil % 10).length, 1);
});

test('столешница 2000×1000 = 2 м², масло 28 000, лак 34 000', () => {
  const s = defaultSettings();
  const t = calcTotals(draftWith([item('rect', { l: '2000', w: '1000' })]), s);
  near(t.area.total, 2);
  assert.equal(t.price.oil.final, 28000);
  assert.equal(t.price.lacquer.final, 34000);
});

test('кромка: только выбранные грани, с толщиной', () => {
  const g = itemGeometry(item('rect', { l: 2000, w: 1000, thickness: 40, edges: { t: true, r: true } }));
  near(g.face, 2);
  near(g.edgeLen, 3000);
  near(g.edge, 0.12);
  near(g.total, 2.12);
  const all = itemGeometry(item('rect', { l: 2000, w: 1000, thickness: 40, edges: { t: true, r: true, b: true, l: true } }));
  near(all.edge, 0.24);
});

test('круглый стол по диаметру', () => {
  const g = itemGeometry(item('circle', { d: 1000, thickness: 40, edges: { c: true } }));
  near(g.face, Math.PI / 4);
  near(g.edge, Math.PI * 0.04);
});

test('трапеция: площадь и боковые грани', () => {
  const g = itemGeometry(item('trap', { a: 100, b: 400, h: 900, qty: 5, thickness: 40, edges: { t: true } }));
  near(g.face, 0.225);
  near(g.edgeLen, Math.hypot(900, 150));
  near(g.total, (0.225 + (Math.hypot(900, 150) * 40) / 1e6) * 5);
});

test('лестница: 10 прямых + 5 трапециевидных', () => {
  const s = defaultSettings();
  const stairs = [
    item('rect', { l: 1000, w: 300, qty: 10 }),
    item('trap', { a: 100, b: 400, h: 900, qty: 5 }),
  ];
  const t = calcTotals(draftWith([], stairs), s);
  near(t.area.stairs, 3 + 1.125);
  assert.equal(t.price.oil.final, roundTo(4.125 * 14000, 100));
});

test('обе стороны и своя площадь', () => {
  near(itemGeometry(item('rect', { l: 1000, w: 1000, bothSides: true })).total, 2);
  const g = itemGeometry(item('custom', { area: '1,5', edgeLen: 2000, thickness: 50, qty: 2 }));
  near(g.total, (1.5 + 0.1) * 2);
});

test('диапазоны цен «от–до»', () => {
  const tiers = [
    { from: '0,1', to: '0,9', oil: 16000, lacquer: 19000 },
    { from: 1, to: 3, oil: 14000, lacquer: 17000 },
    { from: 3, to: '', oil: 12000, lacquer: 15000 },
  ];
  assert.equal(pickTier(tiers, 0.5).tier.oil, 16000);
  assert.equal(pickTier(tiers, 0.9).tier.oil, 16000);
  assert.equal(pickTier(tiers, 1).tier.oil, 14000);
  assert.equal(pickTier(tiers, 3).tier.oil, 12000);
  assert.equal(pickTier(tiers, 50).tier.oil, 12000);
  assert.ok(pickTier(tiers, 2).exact);
  // между диапазонами и ниже первого — ближайший, с пометкой
  assert.deepEqual([pickTier(tiers, 0.93).tier.oil, pickTier(tiers, 0.93).exact], [16000, false]);
  assert.deepEqual([pickTier(tiers, 0.98).tier.oil, pickTier(tiers, 0.98).exact], [14000, false]);
  assert.deepEqual([pickTier(tiers, 0.05).tier.oil, pickTier(tiers, 0.05).exact], [16000, false]);
  assert.equal(tierLabel(tiers[0]), '0,1–0,9 м²');
  assert.equal(tierLabel(tiers[2]), 'от 3 м²');
  assert.equal(tierLabel({ from: 0, to: 1 }), 'до 1 м²');

  // старые диапазоны только с «от» работают как раньше
  const old = [{ from: 0, oil: 16000 }, { from: 1, oil: 14000 }, { from: 10, oil: 12000 }];
  assert.equal(pickTier(old, 0.5).tier.oil, 16000);
  assert.equal(pickTier(old, 9.99).tier.oil, 14000);
  assert.equal(pickTier(old, 10).tier.oil, 12000);

  const s = defaultSettings();
  s.minDiff = 0;
  s.prices.surfaces = tiers;
  const big = calcTotals(draftWith([item('rect', { l: 5000, w: 1000, qty: 2 })]), s);
  assert.equal(big.price.oil.final, 120000);
  const small = calcTotals(draftWith([item('rect', { l: 500, w: 1000 })]), s);
  assert.equal(small.price.oil.final, 8000);
  assert.ok(small.sections.surfaces.exact);
});

test('минимальная разница между лаком и маслом', () => {
  const s = defaultSettings();
  s.prices.surfaces = [{ from: 0, to: '', oil: 11000, lacquer: 13000 }];
  const d = draftWith([item('rect', { l: 1000, w: 1000 })]);
  let t = calcTotals(d, s);
  assert.equal(t.price.oil.final, 11000);
  assert.equal(t.price.lacquer.final, 16000);
  assert.equal(t.price.lacquer.note, 'diff');
  // разница уже больше — ничего не меняется
  s.prices.surfaces[0].lacquer = 20000;
  t = calcTotals(d, s);
  assert.equal(t.price.lacquer.final, 20000);
  assert.equal(t.price.lacquer.note, '');
  // ручная цена масла тянет за собой лак, ручная цена лака — главнее правила
  s.prices.surfaces[0].lacquer = 13000;
  d.manual.oil = '12000';
  assert.equal(calcTotals(d, s).price.lacquer.final, 17000);
  d.manual.lacquer = '12500';
  assert.equal(calcTotals(d, s).price.lacquer.final, 12500);
  // пустой расчёт не показывает «5 000»
  assert.equal(calcTotals(draftWith([item('rect', {})]), s).price.lacquer.final, 0);
});

test('минимальная стоимость заказа', () => {
  const s = defaultSettings();
  s.minOrder = 10000; s.minDiff = 5000;
  const t = calcTotals(draftWith([item('rect', { l: 500, w: 500 })]), s);
  assert.equal(t.price.oil.final, 10000);
  assert.equal(t.price.oil.note, 'min');
  assert.equal(t.price.lacquer.final, 15000);
});

test('режим: считается только выбранный раздел', () => {
  const s = defaultSettings();
  const d = draftWith([item('rect', { l: 2000, w: 1000 })], [item('rect', { l: 1000, w: 300, qty: 10 })]);
  d.mode = 'surfaces';
  near(calcTotals(d, s).area.total, 2);
  d.mode = 'stairs';
  near(calcTotals(d, s).area.total, 3);
  // старые расчёты, где можно было включить оба раздела
  const st = defaultSettings();
  assert.equal(normalizeDraft({ show: { surfaces: true, stairs: true }, surfaces: [{}], stairs: [{}] }, st).mode, 'surfaces');
  assert.equal(normalizeDraft({ show: { surfaces: false, stairs: true }, surfaces: [{}], stairs: [{}] }, st).mode, 'stairs');
  assert.equal(normalizeDraft({ surfaces: [], stairs: [{}] }, st).mode, 'stairs');
  assert.equal(normalizeDraft({ mode: 'surfaces', surfaces: [], stairs: [{}] }, st).mode, 'surfaces');
});

test('трапеция по 4 граням', () => {
  // равнобокая: совпадает с обычным режимом
  const leg = Math.hypot(900, 150);
  const g = itemGeometry(item('trap', { four: true, a: 100, b: 400, s1: leg, s2: leg }));
  near(g.face, 0.225, 1e-6);
  // прямоугольная трапеция: A=300, B=600, верхняя грань 400 (перпендикуляр), нижняя 500
  const r = item('trap', { four: true, a: 300, b: 600, s1: 400, s2: 500, thickness: 40, edges: { b: true } });
  near(faceArea(r), 0.18, 1e-9);
  near(itemGeometry(r).edgeLen, 500, 1e-6);
  near(shapeSides(r).find((x) => x.id === 't').len, 400, 1e-6);
  // A = B — прямоугольник
  near(faceArea(item('trap', { four: true, a: 500, b: 500, s1: 1000, s2: 1000 })), 0.5);
  // грани не сходятся
  const bad = item('trap', { four: true, a: 100, b: 900, s1: 200, s2: 200 });
  assert.equal(faceArea(bad), 0);
  assert.ok(shapeOutline(bad).filled && !shapeOutline(bad).valid);
});

test('своя форма: площадь, торцы, изменение длины стороны', () => {
  const L = [[0, 0], [2400, 0], [2400, 600], [600, 600], [600, 1800], [0, 1800]].map(([x, y]) => ({ x, y, e: false }));
  const it = item('poly', { pts: L, thickness: 40 });
  near(faceArea(it), 2.16);
  it.pts[0].e = true; it.pts[5].e = true;
  const g = itemGeometry(it);
  near(g.edgeLen, 2400 + 1800);
  near(g.total, 2.16 + 4200 * 40 / 1e6);
  // удлиняем верхнюю сторону: правая грань сдвигается, углы остаются прямыми
  const longer = setSideLength(L, 0, 3000);
  assert.deepEqual(longer.map((p) => [p.x, p.y]), [[0, 0], [3000, 0], [3000, 600], [600, 600], [600, 1800], [0, 1800]]);
  near(Math.abs(polyArea(longer)) / 1e6, 2.52);
  assert.equal(faceArea(item('poly', { pts: [] })), 0);
});

test('ночной коэффициент, ручная ставка и ручная цена', () => {
  const s = defaultSettings();
  const d = draftWith([item('rect', { l: 2000, w: 1000 })]);
  d.night = { on: true, k: '1,5' };
  let t = calcTotals(d, s);
  assert.equal(t.price.oil.final, 42000);
  assert.equal(t.price.lacquer.final, 51000);

  d.rates.surfaces.oil = '10000';
  t = calcTotals(d, s);
  assert.equal(t.price.oil.final, 30000);
  assert.equal(t.price.lacquer.final, 51000);

  d.manual.lacquer = '45000';
  t = calcTotals(d, s);
  assert.equal(t.price.lacquer.final, 45000);
  assert.equal(t.price.lacquer.auto, 51000);
  assert.ok(t.price.lacquer.manual);
});

test('округление', () => {
  assert.equal(roundTo(31360, 100), 31400);
  assert.equal(roundTo(31360, 500), 31500);
  assert.equal(roundTo(31360, 1), 31360);
});

test('тексты: подстановка цен', () => {
  const s = defaultSettings();
  const t = calcTotals(draftWith([item('rect', { l: 2000, w: 1000 })]), s);
  const vars = templateVars(t, s);
  const main = renderTemplate(DEFAULT_TEMPLATES[0].body, vars);
  assert.ok(main.includes('Лака — 34 000 ₽'));
  assert.ok(main.includes('Масла — 28 000 ₽'));
  assert.ok(!main.includes('{'));
  const sink = renderTemplate(DEFAULT_TEMPLATES[1].body, vars);
  assert.ok(sink.includes('раковины - 6 000 ₽. Плита - 1 000 ₽.'));
  assert.deepEqual(usedKeys(DEFAULT_TEMPLATES[1].body, vars), ['раковина', 'плита']);
  assert.equal(renderTemplate('Нет такого {ключа}', vars), 'Нет такого {ключа}');
});

test('склонение', () => {
  assert.equal(plural(1, ['ступень', 'ступени', 'ступеней']), 'ступень');
  assert.equal(plural(3, ['ступень', 'ступени', 'ступеней']), 'ступени');
  assert.equal(plural(15, ['ступень', 'ступени', 'ступеней']), 'ступеней');
});

test('нормочас: шлифовка зависит от старого покрытия', () => {
  const s = defaultSettings();
  near(materialCostPerM2(s.cost.materials[0]), 480);   // 4500 ₽ / 750 мл × 40 мл × 2 слоя
  const d = draftWith([item('rect', { l: 2000, w: 1000 })]);
  let t = calcTotals(d, s), c = calcCost(d, s, t);
  near(c.coats.oil.hours.sand, 1);                      // 2 м² × 0,5, старое масло
  near(c.coats.oil.hours.total, 1 + 0.5 + 0.5);         // + нанесение 2×0,25 + подготовка 0,5
  near(c.coats.oil.expenses, 960);
  near(c.coats.oil.profit, 28000 - 960);
  near(c.coats.oil.rate, (28000 - 960) / 2);
  near(c.coats.oil.priceTarget, 2 * 4000 + 960);
  near(c.coats.oil.priceMin, 2 * 2500 + 960);
  assert.equal(c.coats.oil.status, 'good');
  near(c.coats.oil.perM2.target, (2 * 4000 + 960) / 2);
  // старый лак: шлифовка вдвое дольше, причём одинаково для масла и лака
  d.current = 'lacquer';
  c = calcCost(d, s, calcTotals(d, s));
  near(c.coats.oil.hours.sand, 2); near(c.coats.lacquer.hours.sand, 2);
  near(sandHours(2, 'lacquer', s.cost.time), 2); near(sandHours(2, 'oil', s.cost.time), 1);
  // лак: нанесение 2×0,5, подготовка 1,5, материал 900 ₽/м²
  d.coat = 'lacquer';
  c = calcCost(d, s, calcTotals(d, s));
  assert.equal(c.selected, 'lacquer');
  near(c.coats.lacquer.hours.total, 2 + 1 + 1.5);
  near(c.coats.lacquer.materials, 1800);
  // раковина: +6000 к выручке и +1 час
  d.current = 'oil'; d.services = { sink: true };
  c = calcCost(d, s, calcTotals(d, s));
  near(c.coats.lacquer.profit, 34000 + 6000 - 1800);
  // цена вручную ниже минимума
  d.services = {}; d.manual = { oil: '5000', lacquer: '9000' };
  c = calcCost(d, s, calcTotals(d, s));
  assert.equal(c.coats.oil.status, 'bad');
});

test('выбор материала и покраска морилкой', () => {
  const s = defaultSettings();
  s.cost.materials.push({ id: 'm-oil2', name: 'Дорогое масло', kind: 'oil', volume: 1, price: 9000, perM2: 50, layers: 2 });
  s.cost.materials.push({ id: 'm-sand', name: 'Шкурка', kind: 'extra', volume: 1, price: 1000, perM2: 100, layers: 1 });
  const d = draftWith([item('rect', { l: 2000, w: 1000 })]);
  let c = calcCost(d, s, calcTotals(d, s));
  near(c.coats.oil.materials, 960 + 200);               // первое масло + расходник (1000/1000×100 = 100 ₽/м²)
  d.finish = { oil: 'm-oil2', lacquer: null };
  c = calcCost(d, s, calcTotals(d, s));
  near(c.coats.oil.materials, 2 * 900 + 200);
  // покраска: +цена клиенту, +время, +материал
  d.stain = { on: true, id: null };
  const t = calcTotals(d, s);
  assert.equal(t.stain, 6000);
  assert.equal(t.price.oil.final, 28000 + 6000);
  c = calcCost(d, s, t);
  near(c.coats.oil.hours.stain, 2 * 0.2 + 0.25);
  near(c.coats.oil.mats.find((x) => x.m.kind === 'stain').sum, 2 * 80 / 1000 * 2500);
  // сравнение «за м²» не включает покраску
  near(c.coats.oil.perM2.price, 14000);
  d.stain.on = false;
  assert.equal(calcTotals(d, s).stain, 0);
});

test('старые настройки переносятся: часы → минуты, материалы, услуги', () => {
  const s = normalizeSettings({
    cost: {
      time: { sand: 0.6, sandLacquerK: 2, oil: { coat: 0.3, fixed: 1 }, lacquer: { coat: 0.6, fixed: 2 }, stain: { coat: 0.2, fixed: 0.25 } },
      materials: [{ id: 'a', name: 'Масло', coat: 'oil', volume: 1, price: 1000, perM2: 50, layers: 1 }, { id: 'b', name: 'Шкурка', coat: 'both' }],
    },
    services: [{ id: 'sink', key: 'раковина', name: 'Раковина', price: 6000, hours: 1.5 }],
  });
  assert.equal(s.cost.time.sandMin.oil, 36); assert.equal(s.cost.time.sandMin.lacquer, 72);
  assert.equal(s.cost.time.oil.coatMin, 18); assert.equal(s.cost.time.lacquer.fixedMin, 120);
  assert.equal(s.cost.time.stain.coatMin, 12); assert.equal(s.cost.time.stain.fixedMin, 15);
  assert.deepEqual(s.cost.materials.map((m) => m.kind), ['oil', 'extra']);
  assert.equal(s.services[0].min, 90); assert.ok(!('hours' in s.services[0]));
  // новые настройки не трогаются
  const n = normalizeSettings({ cost: { time: { sandMin: { oil: 20, lacquer: 55 } } } });
  assert.equal(n.cost.time.sandMin.oil, 20); assert.equal(n.cost.time.sandMin.lacquer, 55);
});

test('шлифовка в минутах отдельно для старого масла и старого лака', () => {
  const s = defaultSettings();
  s.cost.time.sandMin = { oil: 20, lacquer: 75 };
  near(sandHours(2, 'oil', s.cost.time), 40 / 60);
  near(sandHours(2, 'lacquer', s.cost.time), 150 / 60);
  const d = draftWith([item('rect', { l: 2000, w: 1000 })]);
  d.current = 'lacquer';
  const c = calcCost(d, s, calcTotals(d, s));
  near(c.coats.oil.hours.sand, 150 / 60);
});

test('оценка по фактическим средним подставляется там, где есть данные', () => {
  const s = defaultSettings();
  const d = draftWith([item('rect', { l: 2000, w: 1000 })]);
  const t = calcTotals(d, s);
  assert.equal(calcCost(d, s, t).coats.oil.actual, undefined);          // статистики нет — оценки нет
  const act = { count: 3, sand: { oil: { n: 3, perM2: 0.8 }, lacquer: { n: 0, perM2: 0 } }, coat: { oil: { n: 0, perM2: 0 }, lacquer: { n: 2, perM2: 1 } } };
  const c = calcCost(d, s, t, act);
  // масло: шлифовка по факту 2×0,8 = 1,6 ч, нанесение по плану 2×15 мин + 30 мин = 1 ч
  near(c.coats.oil.actual.hours, 1.6 + 1); assert.equal(c.coats.oil.actual.nCoat, 0);
  near(c.coats.oil.actual.rate, c.coats.oil.profit / 2.6);
  // лак: шлифовка та же (она зависит от старого покрытия, а не от нового), нанесение по факту 2×1 = 2 ч
  near(c.coats.lacquer.actual.hours, 1.6 + 2);
  // старый лак: фактических данных по шлифовке лака нет — берётся норма 60 мин/м²
  d.current = 'lacquer';
  const c2 = calcCost(d, s, calcTotals(d, s), act);
  near(c2.coats.lacquer.actual.hours, 2 + 2); assert.equal(c2.coats.oil.actual, undefined);
});

test('округление: к ближайшему, вниз, вверх и своё в расчёте', () => {
  assert.equal(roundDir(11436, 1000, 'near'), 11000);
  assert.equal(roundDir(11436, 1000, 'up'), 12000);
  assert.equal(roundDir(11400, 100, 'up'), 11400);                 // уже круглое число не прыгает вверх
  assert.equal(roundDir(102340, 5000, 'near'), 100000);
  assert.equal(roundDir(102340, 10000, 'down'), 100000);
  const s = defaultSettings();
  s.cost.travel.perKm = 0;
  s.prices.surfaces = [{ id: 'a', from: 0, to: '', oil: 11436, lacquer: 20000 }];
  const d = draftWith([item('rect', { l: 1000, w: 1000 })]);
  let t = calcTotals(d, s);
  assert.equal(t.price.oil.final, 11400);                          // шаг по умолчанию 100
  near(t.price.oil.exact, 11436);
  d.round = { step: 1000, dir: 'up' };
  t = calcTotals(d, s);
  assert.equal(t.price.oil.final, 12000); near(t.price.oil.exact, 11436);
  d.round = { step: 1000, dir: 'down' };
  assert.equal(calcTotals(d, s).price.oil.final, 11000);
  d.round = { step: 1, dir: 'near' };
  assert.equal(calcTotals(d, s).price.oil.final, 11436);
  // правило «лак дороже масла» учитывает шаг округления
  s.prices.surfaces[0].lacquer = 12000;
  d.round = { step: 1000, dir: 'near' };
  assert.equal(calcTotals(d, s).price.lacquer.final, 16000);       // масло 11000 + 5000
});

test('выезд: время, машина, доплата', () => {
  const s = defaultSettings();
  const d = draftWith([item('rect', { l: 1000, w: 1000 })]);
  d.travel = { km: '100', trips: 1, charge: false, amount: '' };
  let t = calcTotals(d, s), c = calcCost(d, s, t);
  near(c.travel.dist, 200); near(c.travel.carCost, 3000); near(c.travel.hours, 200 / 60);
  assert.equal(t.price.oil.final, 14000);
  assert.ok(c.travelAdvice.need > 0);                  // маленький заказ дорогу не окупает
  d.travel.charge = true;
  t = calcTotals(d, s);
  assert.equal(t.travel, 10000);
  assert.equal(t.price.oil.final, 24000);
  assert.equal(t.price.lacquer.final, 29000);
  d.travel.amount = '4000';
  assert.equal(calcTotals(d, s).price.oil.final, 18000);
});

test('статистика: этапы, общее время и старое покрытие', () => {
  const mk = (id, over) => ({ id, fact: {
    date: '2026-10-05', coat: 'oil', old: 'oil', received: 30000, area: 2, hoursMode: 'stages',
    hours: { sand: 1.2, coat: 0.8, stain: '', services: { sink: 1 }, travel: '', other: '', total: '' },
    materials: { 'm-oil': 200 }, materialsCost: 1000, carCost: 0, expenses: '', ...over,
  } });
  const a = mk('a', {});
  const b = mk('b', { date: '2026-11-02', coat: 'lacquer', old: 'lacquer', received: 50000, area: 3, hours: { sand: 3, coat: 2, services: {} }, materials: {} });
  const c = mk('c', { date: '2026-11-03', hoursMode: 'total', received: 20000, area: 1, hours: { total: 4, travel: 1, sand: 99, coat: 99, services: { sink: 99 } }, materials: { 'm-oil': 100 }, materialsCost: 500 });
  near(factSummary(a).hours, 3);                        // 1,2 + 0,8 + раковина 1
  near(factSummary(a).rate, 29000 / 3);
  near(factSummary(c).hours, 5);                        // общее время работы 4 + дорога 1; этапы игнорируются
  near(factSummary(c).rate, 19500 / 5);
  assert.equal(factSummary(c).byStages, false);
  const st = aggregateStats([a, b, c, { id: 'x', fact: null }, { ...a, deleted: true }]);
  assert.equal(st.count, 3); assert.equal(st.stages, 2);
  near(st.avgCheck, 100000 / 3); near(st.avgRate, (29000 + 49000 + 19500) / (3 + 5 + 5));
  near(st.sand.oil.perM2, 0.6); near(st.sand.lacquer.perM2, 1);   // c в нормы не попал
  const withPlan = aggregateStats([a, b], defaultSettings().cost);
  near(withPlan.sand.oil.planPerM2, 0.5); near(withPlan.sand.lacquer.planPerM2, 1);   // норма из настроек, 30 и 60 мин/м²
  near(withPlan.coat.oil.planPerM2, (2 * 15 + 30) / 60 / 2);                         // нанесение + подготовка на тот же заказ
  near(st.coat.oil.perM2, 0.4); near(st.coat.lacquer.perM2, 2 / 3);
  near(st.services.sink.hours, 1); assert.equal(st.services.sink.n, 1);
  near(st.materials['m-oil'].perM2, 300 / 3 );                    // расход считается и по заказу с общим временем
  assert.deepEqual(st.months.map((m) => m.key), ['2026-11', '2026-10']);
});

test('заказ без времени не искажает средний час', () => {
  const o = (id, received, h) => ({ id, fact: { date: '2026-11-01', coat: 'oil', old: 'oil', received, area: 1, hoursMode: 'total', hours: { total: h, travel: '' }, materials: {}, materialsCost: 0, carCost: 0, expenses: '' } });
  const st = aggregateStats([o('a', 10000, 2), o('b', 50000, 0)]);
  assert.equal(st.count, 2); assert.equal(st.noTime, 1);
  near(st.avgRate, 5000);                               // заказ без времени в час не входит
  near(st.profit, 60000);                               // но в прибыль и выручку входит
  near(st.months[0].rate, 5000);
});

test('последние расчёты: обновление по rid и не больше 10', () => {
  let list = [];
  for (let i = 0; i < 12; i++) list = upsertRecent(list, { rid: 'r' + i, updatedAt: i + 1 });
  assert.equal(list.length, 10);
  assert.equal(list[0].rid, 'r11'); assert.equal(list.at(-1).rid, 'r2');
  // правка уже существующего расчёта не плодит запись, а поднимает её наверх
  list = upsertRecent(list, { rid: 'r5', updatedAt: 100, extra: true });
  assert.equal(list.length, 10); assert.equal(list[0].rid, 'r5'); assert.ok(list[0].extra);
  assert.equal(list.filter((e) => e.rid === 'r5').length, 1);
});


test('manual polygon measurements persist and drive edge area', () => {
  const sketch = [{x:0,y:260,e:true},{x:0,y:0,e:true},{x:930,y:0,e:true},{x:930,y:110,e:true}];
  const lengths = [260,932,110,945];
  const pts = lengths.reduce((p,l,i)=>measurePolySide(p,i,l),sketch);
  const it = item('poly',{pts,thickness:40});
  assert.deepEqual(shapeSides(it).map(s=>s.len),lengths);
  assert.ok(measuredSideError(pts)<0.1);
  near(itemGeometry(it).edgeLen,2247);
  near(faceArea(it),0.17242,0.005);
  const reopened = JSON.parse(JSON.stringify(it));
  assert.deepEqual(shapeSides(reopened).map(s=>s.len),lengths);
  const changed=measurePolySide(reopened.pts,3,950);
  assert.deepEqual(changed.map(p=>p.m),[260,932,110,950]);
  assert.equal(clearPolyMeasurements(changed,[0])[0].m,undefined);
  assert.equal(clearPolyMeasurements(changed,[0])[1].m,932);
  const impossible=[100,100,100,500].reduce((p,l,i)=>measurePolySide(p,i,l),sketch);
  assert.deepEqual(impossible.map(p=>p.m),[100,100,100,500]);
  assert.ok(measuredSideError(impossible)>2);
});


test('winder measurements are independent of input order and partial typing', () => {
  const original = [{x:0,y:415,e:true},{x:0,y:0,e:true},{x:985,y:0,e:true},{x:985,y:110,e:true}];
  const values=[415,985,110,945];
  let sketch=original;
  for(const i of [0,1,2,3]) {
    for(const value of ['','1',String(values[i])]) sketch=setPolyMeasurement(sketch,i,value);
    assert.deepEqual(sketch.slice(0,i+1).map(p=>p.m),values.slice(0,i+1));
    assert.deepEqual(sketch.map(({x,y})=>({x,y})),original.map(({x,y})=>({x,y})));
  }
  const pts=fitMeasuredPolygon(sketch);
  const reverse=fitMeasuredPolygon([3,2,1,0].reduce((ps,i)=>setPolyMeasurement(ps,i,values[i]),original));
  assert.deepEqual(pts,reverse);
  const it=item('poly',{pts,thickness:40});
  assert.deepEqual(shapeSides(it).map(s=>s.len),values);
  near(itemGeometry(it).edgeLen,2455);
  assert.ok(measuredSideError(pts)<0.2);
  assert.ok(faceArea(it)>0.22 && faceArea(it)<0.28);
  assert.deepEqual(setPolyMeasurement(sketch,1,'').map(p=>p.m),[415,undefined,110,945]);
});


test('offset L from six dimensions in cm: exact area and eight edges', () => {
  const vals=['41','98','23','180','64','13'];
  const pts=offsetLPolygon(vals);
  assert.deepEqual(shapeSides({shape:'poly',pts}).map(s=>s.len),[410,980,640,510,1800,640,2030,850]);
  near(faceArea({shape:'poly',pts}),1.5837);
  near(shapeSides({shape:'poly',pts}).reduce((s,v)=>s+v.len,0),7860);
  assert.equal(offsetLPolygon(['41','98','','180','64','13']),null);
  assert.equal(offsetLPolygon(['41','98','23','180','64','65']),null);
  const lengths=[410,980,640,510,1800,640,2030,850];
  const sketch=offsetLPolygon(['40','90','20','170','60','10']).map((p,i)=>({...p,...([2,7].includes(i)?{}:{m:lengths[i]})}));
  const solved=solveOrthogonalPolygon(sketch);
  assert.deepEqual(shapeSides({shape:'poly',pts:solved}).map(s=>s.len),lengths);
  near(faceArea({shape:'poly',pts:solved}),1.5837);
  assert.equal(solveOrthogonalPolygon(sketch.map((p,i)=>i===0?{...p,m:undefined}:p)),null);
});

test('orthogonal mode corrects skewed eight-edge sketch without altering measurements', () => {
  const lengths=[980,640,510,1800,640,2030,850,410];
  const sketch=[[0,980],[70,0],[710,-90],[1040,-480],[2840,-540],[2810,100],[780,245],[410,990]].map(([x,y],i)=>({x,y,m:lengths[i]}));
  const result=orthogonalGeometry(sketch);
  assert.equal(result.valid,true);
  assert.equal(result.exact,true);
  near(faceArea({shape:'poly',pts:result.pts}),1.5837);
  assert.deepEqual(shapeSides({shape:'poly',pts:result.pts}).map(s=>s.len),lengths);
  assert.ok(result.pts.every((p,i)=>p.x===result.pts[(i+1)%8].x||p.y===result.pts[(i+1)%8].y));
  const missing=orthogonalGeometry(sketch.map((p,i)=>[0,7].includes(i)?{...p,m:undefined}:p));
  assert.equal(missing.exact,true);
  near(faceArea({shape:'poly',pts:missing.pts}),1.5837);
  const conflict=orthogonalGeometry(sketch.map((p,i)=>i===0?{...p,m:1000}:p));
  assert.equal(conflict.valid,false);
  assert.equal(conflict.pts[0].m,1000);
});
