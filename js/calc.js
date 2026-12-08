// Чистая логика расчёта: геометрия, тарифы, цены, подстановка в тексты.
// Без обращения к DOM — этот файл проверяется тестами (tests/calc.test.mjs).

/** Разбор числа из поля ввода: «2 000», «1,5», «1.5» → число. Пустое/мусор → 0. */
export function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

export const COATS = ['oil', 'lacquer'];

const dist = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);

/** Площадь многоугольника со знаком (формула шнурков), в единицах координат². */
export function polyArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

/**
 * Контур фигуры в мм (x вправо, y вниз) и идентификаторы сторон.
 * Сторона i идёт от точки i к точке i+1.
 *   Прямоугольник: t/b — длина, l/r — ширина.
 *   Трапеция: l и r — параллельные стороны A и B; t/b — боковые грани.
 *     Обычный режим — длина (расстояние между A и B), трапеция равнобокая.
 *     Режим «4 грани» — боковые грани s1 (верх) и s2 (низ) задаются отдельно.
 *   Своя форма: точки, нарисованные в редакторе.
 */
export function shapeOutline(item) {
  switch (item.shape) {
    case 'rect': {
      const l = num(item.l), w = num(item.w);
      return {
        pts: [{ x: 0, y: 0 }, { x: l, y: 0 }, { x: l, y: w }, { x: 0, y: w }],
        ids: ['t', 'r', 'b', 'l'], valid: l > 0 && w > 0,
      };
    }
    case 'trap': {
      const a = num(item.a), b = num(item.b);
      const ids = ['t', 'r', 'b', 'l'];
      if (item.four) {
        const c = num(item.s1), d = num(item.s2), k = b - a;
        let t = 0, h = 0;
        if (Math.abs(k) < 1e-9) h = c > 0 && d > 0 ? (c + d) / 2 : 0;
        else {
          t = (d * d - c * c - k * k) / (2 * k);
          const h2 = c * c - t * t;
          h = h2 > 0 ? Math.sqrt(h2) : 0;
        }
        const valid = h > 0 && a + b > 0 && c > 0 && d > 0;
        if (!valid) return { pts: [], ids, valid: false, filled: a + b > 0 && c > 0 && d > 0 };
        return { pts: [{ x: 0, y: 0 }, { x: h, y: t }, { x: h, y: t + b }, { x: 0, y: a }], ids, valid };
      }
      const h = num(item.h), m = Math.max(a, b);
      return {
        pts: [{ x: 0, y: (m - a) / 2 }, { x: h, y: (m - b) / 2 }, { x: h, y: (m + b) / 2 }, { x: 0, y: (m + a) / 2 }],
        ids, valid: h > 0 && m > 0,
      };
    }
    case 'poly': {
      const pts = (item.pts || []).map((p) => ({ x: num(p.x), y: num(p.y) }));
      return { pts, ids: pts.map((_, i) => String(i)), valid: pts.length >= 3 && Math.abs(polyArea(pts)) > 0 };
    }
    default:
      return { pts: [], ids: [], valid: false };
  }
}

/** Грани (торцы) фигуры: длина в мм и признак «учитывается». */
export function shapeSides(item) {
  if (item.shape === 'circle') return [{ id: 'c', len: Math.PI * num(item.d), on: !!item.edges?.c }];
  const o = shapeOutline(item);
  return o.ids.map((id, i) => ({
    id,
    len: o.pts.length ? (item.shape === 'poly' ? measuredSideLength({ ...o.pts[i], m: item.pts[i].m }, o.pts[(i + 1) % o.pts.length]) : dist(o.pts[i], o.pts[(i + 1) % o.pts.length])) : 0,
    on: item.shape === 'poly' ? !!item.pts?.[i]?.e : !!item.edges?.[id],
  }));
}

/** Площадь лицевой поверхности одной штуки, м². */
export function faceArea(item) {
  switch (item.shape) {
    case 'circle': { const d = num(item.d); return (Math.PI * d * d) / 4 / 1e6; }
    case 'custom': return num(item.area);
    default: {
      const o = shapeOutline(item);
      return o.valid ? Math.abs(polyArea(o.pts)) / 1e6 : 0;
    }
  }
}

/** Изменить длину стороны i: соседняя сторона сдвигается параллельно себе (прямые углы сохраняются). */
export function setSideLength(pts, i, length) {
  const n = pts.length;
  const a = pts[i], b = pts[(i + 1) % n];
  const len = dist(a, b);
  if (!(len > 0) || !(length > 0)) return pts;
  const k = (length - len) / len;
  const dx = (b.x - a.x) * k, dy = (b.y - a.y) * k;
  const out = pts.map((p) => ({ ...p }));
  const move = n > 3 ? [(i + 1) % n, (i + 2) % n] : [(i + 1) % n];
  for (const j of move) { out[j].x = Math.round((out[j].x + dx) * 10) / 10; out[j].y = Math.round((out[j].y + dy) * 10) / 10; }
  return out;
}

export function offsetLPolygon(values,edges=[]){
  if(!Array.isArray(values)||values.length!==6||values.some(v=>String(v??'').trim()===''))return null;
  const [a,b,c,d,e,f]=values.map(v=>Number(String(v).replace(',','.'))*10);
  if(![a,b,c,d,e,f].every(v=>Number.isFinite(v)&&v>0)||f>=e||f>=b)return null;
  const y=e-f, bottom=y+b;
  return [[a,bottom],[0,bottom],[0,y],[a+c,y],[a+c,0],[a+c+d,0],[a+c+d,e],[a,e]].map(([x,y],i)=>({x,y,e:!!edges[i]?.e}));
}

// Choose alternating horizontal/vertical directions from the sketch, not from measured lengths.
export function orthogonalDirections(pts) {
  if (pts.length < 4 || pts.length % 2) return null;
  const vectors = pts.map((p,i) => {
    const q=pts[(i+1)%pts.length]; return {x:q.x-p.x,y:q.y-p.y};
  });
  const score = first => vectors.reduce((s,v,i) => s+Math.abs(v[(i+first)%2?'y':'x']),0);
  const first=score(1)>score(0)?1:0;
  const dirs=vectors.map((v,i)=>{
    const axis=(i+first)%2?'y':'x'; return {axis,sign:Math.sign(v[axis]),length:Math.abs(v[axis])};
  });
  return dirs.every(d=>d.sign)?dirs:null;
}

// Preserve the outline's topology and measured lengths. Only unknown lengths
// are estimated; if all constraints cannot close, return a rectangular sketch
// with an explicit conflict rather than silently falling back to a slanted polygon.
export function orthogonalGeometry(pts) {
  const dirs=orthogonalDirections(pts);
  if(!dirs)return {pts,valid:false,exact:false};
  const measured=pts.map(p=>Number.isFinite(p.m)&&p.m>0?p.m:null);
  const build = (lengths) => {
    let x=pts[0].x,y=pts[0].y;
    return pts.map((p,i)=>{const q={...p,x,y},d=dirs[i];if(d.axis==='x')x+=d.sign*lengths[i];else y+=d.sign*lengths[i];return q;});
  };
  const balance=(values) => {
    const lengths=dirs.map((d,i)=>values[i]??d.length);
    let exact=true;
    for(const axis of ['x','y']){
      const ids=dirs.map((d,i)=>d.axis===axis?i:-1).filter(i=>i>=0);
      const missing=ids.filter(i=>values[i]===null);
      if(missing.length>1)exact=false;
      const residual=ids.reduce((s,i)=>s+dirs[i].sign*lengths[i],0);
      if(Math.abs(residual)>1e-7){
        const grow=missing.filter(i=>dirs[i].sign===-Math.sign(residual));
        const shrink=missing.filter(i=>dirs[i].sign===Math.sign(residual));
        const delta=Math.abs(residual);
        if(grow.length){const sum=grow.reduce((s,i)=>s+lengths[i],0);for(const i of grow)lengths[i]+=delta*lengths[i]/sum;}
        else if(shrink.length){const sum=shrink.reduce((s,i)=>s+lengths[i],0);if(sum<=delta)return null;for(const i of shrink)lengths[i]-=delta*lengths[i]/sum;}
        else return null;
      }
    }
    const out=build(lengths);
    // Validate topology using the exact solver with every edge constrained.
    const check=solveOrthogonalPolygon(out.map((p,i)=>({...p,m:lengths[i]})));
    return check?{pts:out,valid:true,exact}:null;
  };
  const result=balance(measured);
  if(result)return result;
  const preview=balance(measured.map(()=>null));
  return {pts:preview?.pts||pts,valid:false,exact:false};
}

export function solveOrthogonalPolygon(pts){
  if(pts.length<4)return null;
  const dirs=pts.map((p,i)=>{
    const q=pts[(i+1)%pts.length],dx=q.x-p.x,dy=q.y-p.y;
    if(Math.abs(dx)<0.001&&Math.abs(dy)>0.001)return {axis:'y',sign:Math.sign(dy)};
    if(Math.abs(dy)<0.001&&Math.abs(dx)>0.001)return {axis:'x',sign:Math.sign(dx)};
    return null;
  });
  if(dirs.some(d=>!d)||dirs.some((d,i)=>d.axis===dirs[(i+1)%dirs.length].axis))return null;
  const lengths=pts.map(p=>Number.isFinite(p.m)&&p.m>0?p.m:null);
  for(const axis of ['x','y']){
    const indices=dirs.map((d,i)=>d.axis===axis?i:-1).filter(i=>i>=0);
    const missing=indices.filter(i=>lengths[i]===null);
    if(missing.length>1)return null;
    const sum=indices.reduce((s,i)=>s+dirs[i].sign*(lengths[i]??0),0);
    if(missing.length===1){const i=missing[0];lengths[i]=-sum*dirs[i].sign;}
    else if(Math.abs(sum)>0.001)return null;
  }
  if(lengths.some(l=>!Number.isFinite(l)||l<=0))return null;
  let x=pts[0].x,y=pts[0].y;
  const out=pts.map((p,i)=>{const q={...p,x,y},d=dirs[i];if(d.axis==='x')x+=d.sign*lengths[i];else y+=d.sign*lengths[i];return q;});
  if(Math.abs(polyArea(out))<0.001)return null;
  // Reject self-crossings and non-adjacent contacts.
  for(let i=0;i<out.length;i++)for(let j=i+2;j<out.length;j++){
    if(i===0&&j===out.length-1)continue;
    const a=out[i],b=out[(i+1)%out.length],c=out[j],d=out[(j+1)%out.length];
    if(Math.max(Math.min(a.x,b.x),Math.min(c.x,d.x))<=Math.min(Math.max(a.x,b.x),Math.max(c.x,d.x))&&Math.max(Math.min(a.y,b.y),Math.min(c.y,d.y))<=Math.min(Math.max(a.y,b.y),Math.max(c.y,d.y)))return null;
  }
  return out;
}

export function measuredSideLength(p,q) {
  return Number.isFinite(p.m) && p.m > 0 ? p.m : dist(p,q);
}

export function measuredSideError(pts) {
  return pts.reduce((max,p,i)=>Number.isFinite(p.m)&&p.m>0?Math.max(max,Math.abs(p.m-dist(p,pts[(i+1)%pts.length]))):max,0);
}

// Measurements are independent of the sketch; blank input removes only this measurement.
export function setPolyMeasurement(pts, i, value) {
  if (!pts[i]) return pts;
  const length = Number(value);
  return pts.map((p,j) => {
    if (j !== i) return p;
    const {m,...rest} = p;
    return Number.isFinite(length) && length > 0 ? {...rest,m:length} : rest;
  });
}

export function measurePolySide(pts,i,length) {
  if (!Number.isFinite(length) || length<=0 || !pts[i] || pts.length<3) return pts;
  return fitMeasuredPolygon(setPolyMeasurement(pts,i,length));
}

export function fitMeasuredPolygon(pts) {
  const out=pts.map(p=>({...p}));
  // Project all measured edges together. The sketch supplies the otherwise unknown angles.
  // Both endpoints move symmetrically; original measurements are never overwritten.
  for(let pass=0;pass<600;pass++){
    if(measuredSideError(out)<0.02) break;
    const delta=out.map(()=>({x:0,y:0}));
    for(let j=0;j<out.length;j++){
      const a=out[j], k=(j+1)%out.length,b=out[k];
      if(!Number.isFinite(a.m)||a.m<=0) continue;
      const d=dist(a,b);
      const ux=d>1e-9?(b.x-a.x)/d:1,uy=d>1e-9?(b.y-a.y)/d:0;
      const step=(d-a.m)*0.35;
      delta[j].x+=ux*step;delta[j].y+=uy*step;
      delta[k].x-=ux*step;delta[k].y-=uy*step;
    }
    out.forEach((p,j)=>{p.x+=delta[j].x;p.y+=delta[j].y;});
  }
  return out.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))?out:pts;
}

export function clearPolyMeasurements(pts,indices) {
  return pts.map((p,i)=>{
    if(!indices.includes(i))return p;
    const {m,...rest}=p;return rest;
  });
}

/** Полная геометрия позиции: лицевая площадь, кромка, итог с учётом количества. */
export function itemGeometry(item) {
  const qty = Math.max(0, num(item.qty));
  const face = faceArea(item) * (item.bothSides ? 2 : 1);
  const edgeLen = item.shape === 'custom'
    ? num(item.edgeLen)
    : shapeSides(item).reduce((s, side) => s + (side.on ? side.len : 0), 0);
  const edge = (edgeLen * num(item.thickness)) / 1e6;
  const unit = face + edge;
  return { qty, face, edgeLen, edge, unit, total: unit * qty };
}

export function sectionArea(items) {
  return (items || []).reduce((s, it) => s + itemGeometry(it).total, 0);
}

const isSet = (v) => v !== null && v !== undefined && String(v).trim() !== '';

/** Диапазоны по возрастанию «от». */
export function sortedTiers(tiers) {
  return [...(tiers || [])].sort((x, y) => num(x.from) - num(y.from));
}

/**
 * Диапазон цены для площади. Сначала ищется диапазон, в который площадь попадает
 * («от» ≤ площадь ≤ «до»; пустое «до» — без верхней границы). Если такого нет
 * (площадь между диапазонами или за их пределами) — берётся ближайший, exact = false.
 */
export function pickTier(tiers, area) {
  const list = sortedTiers(tiers);
  if (!list.length) return { tier: null, exact: true };
  const eps = 1e-9;
  const lo = (t) => num(t.from);
  const hi = (t) => (isSet(t.to) ? num(t.to) : Infinity);
  let hit = null;
  for (const t of list) if (lo(t) <= area + eps && area <= hi(t) + eps) hit = t;
  if (hit) return { tier: hit, exact: true };
  let best = list[0], bestGap = Infinity;
  for (const t of list) {
    const gap = area < lo(t) ? lo(t) - area : area - hi(t);
    if (gap < bestGap - eps) { best = t; bestGap = gap; }
  }
  return { tier: best, exact: false };
}

/** Подпись диапазона: «0,1–0,9 м²», «от 3 м²», «до 1 м²». */
export function tierLabel(tier) {
  if (!tier) return '';
  const from = num(tier.from), hasTo = isSet(tier.to);
  if (hasTo) return from > 0 ? `${fmtNum(from)}–${fmtNum(tier.to)} м²` : `до ${fmtNum(tier.to)} м²`;
  return from > 0 ? `от ${fmtNum(from)} м²` : '';
}

export function roundTo(value, step) {
  const s = num(step) || 1;
  return Math.round(value / s) * s;
}

/** Округление до шага: near — к ближайшему, down — вниз, up — вверх. */
export function roundDir(value, step, dir = 'near') {
  const s = num(step) || 1, q = value / s;
  const r = dir === 'down' ? Math.floor(q + 1e-9) : dir === 'up' ? Math.ceil(q - 1e-9) : Math.round(q);
  return r * s;
}

/** Округление расчёта: своё, если задано в самом расчёте, иначе из настроек. */
export function roundingOf(draft, settings) {
  const own = draft?.round || {};
  return {
    step: isSet(own.step) ? Math.max(1, num(own.step)) : Math.max(1, num(settings.rounding) || 1),
    dir: ['down', 'up', 'near'].includes(own.dir) ? own.dir : (settings.roundingDir || 'near'),
  };
}

/** Главный расчёт: площади, применённые ставки, итоговые цены. */
export function calcTotals(draft, settings) {
  const mode = draft.mode === 'stairs' ? 'stairs' : 'surfaces';
  const area = {
    surfaces: mode === 'surfaces' ? sectionArea(draft.surfaces) : 0,
    stairs: mode === 'stairs' ? sectionArea(draft.stairs) : 0,
  };
  area.total = area.surfaces + area.stairs;

  const sections = {};
  for (const key of ['surfaces', 'stairs']) {
    const tiers = settings.prices[key];
    const basis = settings.tierBy === 'section' ? area[key] : area.total;
    const { tier, exact } = pickTier(tiers, basis);
    const rate = {}, auto = {}, overridden = {};
    for (const c of COATS) {
      auto[c] = num(tier?.[c]);
      const ov = draft.rates?.[key]?.[c];
      overridden[c] = isSet(ov);
      rate[c] = overridden[c] ? num(ov) : auto[c];
    }
    sections[key] = {
      area: area[key], tier, rate, auto, overridden,
      label: tiers.length > 1 ? tierLabel(tier) : '',
      exact: exact || basis <= 0,
    };
  }

  const k = draft.night?.on ? Math.max(1, num(draft.night.k)) : 1;
  const has = area.total > 0;
  const minOrder = has ? num(settings.minOrder) : 0;
  const minDiff = has ? num(settings.minDiff) : 0;
  // Доплата за выезд (если включена в расчёте): по тарифу за км или своей суммой.
  const tp = travelPlan(draft, settings.cost);
  const travel = has && draft.travel?.charge
    ? (isSet(draft.travel.amount) ? num(draft.travel.amount) : tp.tariff) : 0;
  // Покраска морилкой: цена за м² прибавляется к обоим покрытиям.
  const stain = has && draft.stain?.on ? area.total * num(settings.cost?.stainPrice) : 0;
  const discountValue = has ? Math.max(0, num(draft.discount?.value)) : 0;
  const rnd = roundingOf(draft, settings);
  const price = {};
  // Масло считается первым: цена лака зависит от него (минимальная разница).
  for (const c of COATS) {
    const base = area.surfaces * sections.surfaces.rate[c] + area.stairs * sections.stairs.rate[c];
    let work = base * k, note = '';
    if (work < minOrder) { work = minOrder; note = 'min'; }
    let exact = work + travel + stain;                 // цена без округления
    let auto = roundDir(exact, rnd.step, rnd.dir);
    if (c === 'lacquer' && minDiff > 0 && auto < price.oil.gross + minDiff) {
      auto = roundDir(price.oil.gross + minDiff, rnd.step, 'up'); exact = auto; note = 'diff';
    }
    const manual = draft.manual?.[c];
    const gross = isSet(manual) ? num(manual) : auto;
    const requested = draft.discount?.unit === 'rub' ? discountValue : gross * Math.min(discountValue, 100) / 100;
    const discount = Math.max(0, Math.min(gross, requested >= gross ? gross : Math.round(requested)));
    const final = gross - discount;
    price[c] = { base, exact, calc: auto, auto, note, manual: isSet(manual), gross, discount, final };
  }
  return { area, sections, k, price, travel, stain, mode, round: rnd };
}

/** Округляем доли согласованной суммы, распределяя оставшиеся шаги по наибольшим остаткам. */
function splitQuotePrice(positions, totalArea, gross, orderStep) {
  const amount = Math.abs(Math.round(gross));
  const sign = gross < 0 ? -1 : 1;
  if (positions.length < 2 || !amount) return positions.map(() => sign * amount);

  const shares = positions.map((position) => amount * (position.total / totalArea));
  const smallest = Math.min(...shares);
  const step = [1000, 500, 100, 10, 1].find((candidate) => candidate <= Math.min(orderStep, smallest)) || 1;
  const remainder = amount % step;
  const largest = shares.indexOf(Math.max(...shares));
  const quotas = shares.map((share, i) => {
    const units = (share - (i === largest ? remainder : 0)) / step;
    const whole = Math.floor(units);
    return { i, whole, fraction: units - whole };
  });
  const left = Math.floor(amount / step) - quotas.reduce((sum, quota) => sum + quota.whole, 0);
  const prices = quotas.map(({ i, whole }) => whole * step + (i === largest ? remainder : 0));
  quotas.sort((a, b) => b.fraction - a.fraction || shares[b.i] - shares[a.i]);
  for (const { i } of quotas.slice(0, left)) prices[i] += step;
  return prices.map((price) => sign * price);
}

/** Распределяем общую цену до скидки по площади обработки, включая количество и торцы. */
export function calcQuote(draft, totals, defaultName) {
  const items = (draft[totals.mode] || []).map((item) => ({ item, ...itemGeometry(item) }));
  const positions = items.filter((item) => item.total > 0);
  const incomplete = positions.length !== items.length;
  const split = Object.fromEntries(COATS.map((coat) => [
    coat, splitQuotePrice(positions, totals.area.total, totals.price[coat].gross, totals.round.step),
  ]));
  const rows = positions.map(({ item, qty, total }, i) => {
    const price = { oil: split.oil[i], lacquer: split.lacquer[i] };
    return { item, qty, area: total, name: String(item.name || '').trim() || defaultName(item), price };
  });
  return { rows, incomplete, price: totals.price, selectedTotals: draft.quoteTotals, hasDiscount: COATS.some((coat) => totals.price[coat].discount > 0) };
}

export function quoteTotalOptions(quote) {
  const { oil, lacquer } = quote.price;
  // НПД начисляется с полученной суммы. Округление вверх сохраняет целевой остаток.
  const covered = (amount, rate) => Math.ceil(Math.max(0, amount) * 100 / (100 - rate));
  return [
    { id: 'base', label: quote.hasDiscount ? 'Итого без скидки' : 'Итого',
      price: { oil: oil.gross ?? oil.final, lacquer: lacquer.gross ?? lacquer.final } },
    { id: 'discount', label: 'Итого со скидкой', available: quote.hasDiscount,
      price: { oil: oil.final, lacquer: lacquer.final } },
    { id: 'individual', label: 'К оплате физлицом', method: 'Наличными или переводом',
      price: { oil: covered(oil.final, 4), lacquer: covered(lacquer.final, 4) } },
    { id: 'business', label: 'К оплате организацией / ИП', method: 'Оплата по счёту',
      price: { oil: covered(oil.final, 6), lacquer: covered(lacquer.final, 6) } },
  ];
}

export function quoteTotalRows(quote) {
  const options = quoteTotalOptions(quote);
  const selected = options.filter(({ id, available }) => available !== false && quote.selectedTotals?.includes(id));
  if (!selected.length) selected.push(options[quote.hasDiscount ? 1 : 0]);
  const adjusted = selected.some(({ id }) => id !== 'base');
  const { oil, lacquer } = quote.price;
  const discount = quote.hasDiscount && adjusted ? [{
    id: 'saving', label: 'Скидка', price: { oil: -oil.discount, lacquer: -lacquer.discount },
  }] : [];
  const base = selected.find(({ id }) => id === 'base');
  return [...(base ? [base] : []), ...discount, ...selected.filter(({ id }) => id !== 'base')];
}

export function quoteText(quote, currency, withTotal = true, omitTotalId = null) {
  const prices = ({ oil, lacquer }) => `масло-воск ${fmtPrice(oil, currency)} · лак ${fmtPrice(lacquer, currency)}`;
  const lines = quote.rows.map(({ name, qty, price }) =>
    `${name}${qty !== 1 ? ` (${fmtNum(qty)} шт.)` : ''} — ${prices(price)}`);
  for (const { id, label, method, price } of quoteTotalRows(quote)) {
    if (id !== omitTotalId && (withTotal || id === 'saving' || method)) {
      lines.push(`${label}${method ? ` (${method.toLowerCase()})` : ''} — ${prices(price)}`);
    }
  }
  return lines.join('\n');
}

// ── Себестоимость и нормочас ────────────────────────────────────

/** Стоимость материала на 1 м² с учётом числа слоёв. Расход — мл на м² на один слой. */
export function materialCostPerM2(m) {
  const ml = num(m.volume) * 1000;
  return ml > 0 ? (num(m.price) / ml) * materialMlPerM2(m) : 0;
}
export function materialMlPerM2(m) {
  return num(m.perM2) * Math.max(1, num(m.layers) || 1);
}
export const MAT_KINDS = ['oil', 'lacquer', 'stain', 'extra'];
export const materialsOfKind = (cost, kind) => (cost?.materials || []).filter((m) => m.kind === kind);
/** Материал выбранного вида: по id из расчёта, а если не выбран или удалён — первый в списке. */
export function pickMaterial(cost, kind, id) {
  const list = materialsOfKind(cost, kind);
  return list.find((m) => m.id === id) || list[0] || null;
}
/** Материалы, которые уйдут в расчёт при покрытии coat: выбранный финиш, морилка (если включена) и расходники. */
export function usedMaterials(draft, cost, coat) {
  const list = [];
  const fin = pickMaterial(cost, coat, draft?.finish?.[coat]);
  if (fin) list.push(fin);
  if (draft?.stain?.on) { const st = pickMaterial(cost, 'stain', draft.stain.id); if (st) list.push(st); }
  return list.concat(materialsOfKind(cost, 'extra'));
}
/** Часы шлифовки: норма в минутах на м² зависит от того, что на поверхности сейчас. */
export function sandHours(area, current, time) {
  return (area * num(current === 'lacquer' ? time?.sandMin?.lacquer : time?.sandMin?.oil)) / 60;
}
/** Время услуги в часах (в настройках — в минутах). */
export const svcHours = (s) => num(s.min) / 60;

/** Дорога: километры туда-обратно, время в пути, себестоимость машины и сумма по тарифу для клиента. */
export function travelPlan(draft, cost) {
  const km = num(draft?.travel?.km);
  const trips = Math.max(1, num(draft?.travel?.trips) || 1);
  const dist = km * 2 * trips;
  const speed = num(cost?.travel?.speed) || 60;
  return { km, trips, dist, hours: dist / speed, carCost: dist * num(cost?.travel?.costPerKm), tariff: dist * num(cost?.travel?.perKm) };
}

/** Услуги, включённые в заказ (раковина, плита…). */
export function orderServices(draft, settings) {
  return (settings.services || []).filter((s) => draft.services?.[s.id]);
}

/**
 * Проверка цены нормочасом. Для каждого покрытия (чем покрываем):
 *   время = шлифовка (зависит от старого покрытия) + нанесение + подготовка + покраска + услуги + дорога
 *   себестоимость = материалы + машина
 *   прибыль = выручка − себестоимость;  «ваш час» = прибыль / время
 *   цена по желаемому/минимальному часу = время × час + себестоимость
 */
export function calcCost(draft, settings, totals, actual) {
  const cost = settings.cost;
  const area = totals.area.total;
  const tp = travelPlan(draft, cost);
  const services = orderServices(draft, settings);
  const servicesRevenue = services.reduce((s, x) => s + num(x.price), 0);
  const servicesHours = services.reduce((s, x) => s + svcHours(x), 0);
  const rateTarget = num(cost.rateTarget), rateMin = num(cost.rateMin);
  const stainOn = !!draft.stain?.on && area > 0;
  const selected = draft.coat === 'lacquer' ? 'lacquer' : 'oil';
  const out = { area, travel: tp, services, servicesRevenue, rateTarget, rateMin, selected, stainOn, coats: {} };

  for (const c of COATS) {
    const t = cost.time[c] || {};
    const hours = {
      sand: sandHours(area, draft.current, cost.time),
      coat: (area * num(t.coatMin)) / 60,
      fixed: area > 0 ? num(t.fixedMin) / 60 : 0,
      stain: stainOn ? (area * num(cost.time.stain?.coatMin) + num(cost.time.stain?.fixedMin)) / 60 : 0,
      services: servicesHours, travel: tp.hours,
    };
    hours.work = hours.sand + hours.coat + hours.fixed;
    hours.total = hours.work + hours.stain + hours.services + hours.travel;
    const mats = usedMaterials(draft, cost, c).map((m) => ({ m, sum: materialCostPerM2(m) * area, stain: m.kind === 'stain' }));
    const materials = mats.reduce((s, x) => s + x.sum, 0);
    const materialsWork = mats.filter((x) => !x.stain).reduce((s, x) => s + x.sum, 0);
    const expenses = materials + tp.carCost;
    const revenue = totals.price[c].final + servicesRevenue;
    const profit = area > 0 ? revenue - expenses : 0;
    const rate = hours.total > 0 ? profit / hours.total : 0;
    const priceTarget = hours.total * rateTarget + expenses;
    const priceMin = hours.total * rateMin + expenses;
    out.coats[c] = {
      hours, mats, materials, carCost: tp.carCost, expenses, revenue, profit, rate, priceTarget, priceMin,
      status: area <= 0 ? 'none' : rate >= rateTarget ? 'good' : rate >= rateMin ? 'warn' : 'bad',
      // Сравнение «за м²»: только сама работа с покрытием, без покраски, услуг и дороги.
      perM2: area > 0 ? {
        price: (totals.price[c].final - (totals.travel || 0) - (totals.stain || 0)) / area,
        target: (hours.work * rateTarget + materialsWork) / area,
        min: (hours.work * rateMin + materialsWork) / area,
      } : null,
    };
    // Оценка по фактическим средним из выполненных заказов (шлифовка по старому покрытию, нанесение вместе с подготовкой).
    const aSand = actual?.sand?.[draft.current === 'lacquer' ? 'lacquer' : 'oil'];
    const aCoat = actual?.coat?.[c];
    if (area > 0 && (aSand?.n || aCoat?.n)) {
      const sandH = aSand?.n ? area * aSand.perM2 : hours.sand;
      const coatH = aCoat?.n ? area * aCoat.perM2 : hours.coat + hours.fixed;
      const total = sandH + coatH + hours.stain + hours.services + hours.travel;
      out.coats[c].actual = {
        hours: total, rate: total > 0 ? profit / total : 0, priceTarget: total * rateTarget + expenses,
        nSand: aSand?.n || 0, nCoat: aCoat?.n || 0,
      };
    }
  }

  // Подсказка по выезду: сколько добавить, чтобы с дорогой выйти на желаемый час (для выбранного покрытия).
  if (tp.dist > 0 && area > 0) {
    const x = out.coats[selected];
    const gap = x.priceTarget - x.revenue;
    out.travelAdvice = { charged: totals.travel || 0, tariff: tp.tariff, need: gap > 0 ? Math.ceil(gap / 100) * 100 : 0 };
  }
  return out;
}

// ── Факт и статистика ───────────────────────────────────────────

/**
 * Итоги выполненного заказа по введённому факту.
 * Время вводится по этапам или одним числом (hoursMode: 'total') — тогда этапы в нормы не попадают.
 */
export function factSummary(order) {
  const f = order?.fact;
  if (!f) return null;
  const h = f.hours || {};
  const total = f.hoursMode === 'total';
  const servicesHours = Object.values(h.services || {}).reduce((s, v) => s + num(v), 0);
  // Дорога учитывается всегда: и при вводе по этапам, и когда указано только общее время работы.
  const hours = total ? num(h.total) + num(h.travel) : num(h.sand) + num(h.coat) + num(h.stain) + servicesHours + num(h.travel) + num(h.other);
  const expenses = num(f.materialsCost) + num(f.carCost) + num(f.expenses);
  const received = num(f.received);
  const profit = received - expenses;
  const area = num(f.area);
  return {
    received, hours, expenses, profit, area, byStages: !total,
    rate: hours > 0 ? profit / hours : 0,
    perM2: area > 0 ? received / area : 0,
  };
}

/** Последние расчёты: запись обновляется по rid, новые сверху, хранится не больше max штук. */
export function upsertRecent(list, entry, max = 10) {
  return [entry, ...(list || []).filter((e) => e.rid !== entry.rid)].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, max);
}

/** Сводная статистика по выполненным заказам. */
export function aggregateStats(orders, cost) {
  const done = (orders || []).filter((o) => !o.deleted && o.fact);
  // rateProfit/rateHours — только заказы с указанным временем: без времени час посчитать нельзя.
  const sum = { count: 0, received: 0, profit: 0, hours: 0, area: 0, expenses: 0, stages: 0, rateProfit: 0, rateHours: 0, noTime: 0 };
  const acc = () => ({ h: 0, area: 0, n: 0, plan: 0 });
  const sand = { oil: acc(), lacquer: acc() }, coat = { oil: acc(), lacquer: acc() }, stain = acc();
  const services = {}, materials = {}, months = {};
  // plan — сколько часов дали бы нормы из настроек на те же заказы: сравнение «факт против нормы» честное при любой площади
  const add = (a, hrs, area, plan = 0) => { if (hrs > 0 && area > 0) { a.h += hrs; a.area += area; a.n++; a.plan += plan; } };
  const T = cost?.time;
  for (const o of done) {
    const f = o.fact, fs = factSummary(o), h = f.hours || {};
    sum.count++; sum.received += fs.received; sum.profit += fs.profit; sum.hours += fs.hours; sum.area += fs.area; sum.expenses += fs.expenses;
    if (fs.hours > 0) { sum.rateProfit += fs.profit; sum.rateHours += fs.hours; } else sum.noTime++;
    if (fs.byStages) {
      sum.stages++;
      const old = f.old === 'lacquer' ? 'lacquer' : 'oil', nc = f.coat === 'lacquer' ? 'lacquer' : 'oil';
      add(sand[old], num(h.sand), fs.area, T ? (fs.area * num(T.sandMin?.[old])) / 60 : 0);
      add(coat[nc], num(h.coat), fs.area, T ? (fs.area * num(T[nc]?.coatMin) + num(T[nc]?.fixedMin)) / 60 : 0);
      add(stain, num(h.stain), fs.area, T ? (fs.area * num(T.stain?.coatMin) + num(T.stain?.fixedMin)) / 60 : 0);
      for (const [id, v] of Object.entries(h.services || {})) {
        if (num(v) > 0) { services[id] ||= { hours: 0, n: 0 }; services[id].hours += num(v); services[id].n++; }
      }
    }
    // Расход материалов не зависит от того, как введено время.
    for (const [id, v] of Object.entries(f.materials || {})) {
      if (num(v) > 0 && fs.area > 0) { materials[id] ||= { ml: 0, area: 0, n: 0 }; materials[id].ml += num(v); materials[id].area += fs.area; materials[id].n++; }
    }
    const key = String(f.date || '').slice(0, 7) || 'без даты';
    months[key] ||= { key, count: 0, received: 0, profit: 0, hours: 0, area: 0, rateProfit: 0, rateHours: 0 };
    const m = months[key];
    m.count++; m.received += fs.received; m.profit += fs.profit; m.hours += fs.hours; m.area += fs.area;
    if (fs.hours > 0) { m.rateProfit += fs.profit; m.rateHours += fs.hours; }
  }
  const div = (a, b) => (b > 0 ? a / b : 0);
  const norm = (a) => ({ n: a.n, perM2: div(a.h, a.area), planPerM2: div(a.plan, a.area) });
  return {
    ...sum,
    avgCheck: div(sum.received, sum.count), avgPerM2: div(sum.received, sum.area), avgRate: div(sum.rateProfit, sum.rateHours),
    sand: { oil: norm(sand.oil), lacquer: norm(sand.lacquer) },
    coat: { oil: norm(coat.oil), lacquer: norm(coat.lacquer) },
    stain: norm(stain),
    services: Object.fromEntries(Object.entries(services).map(([id, v]) => [id, { n: v.n, hours: div(v.hours, v.n) }])),
    materials: Object.fromEntries(Object.entries(materials).map(([id, v]) => [id, { n: v.n, perM2: div(v.ml, v.area) }])),
    months: Object.values(months).sort((a, b) => (a.key < b.key ? 1 : -1)).map((m) => ({ ...m, rate: div(m.rateProfit, m.rateHours) })),
  };
}

// ── Форматирование ──────────────────────────────────────────────

const NBSP = ' ';

export function fmtNum(n, digits = 2) {
  return num(n).toLocaleString('ru-RU', { maximumFractionDigits: digits });
}
export function fmtArea(n) {
  return num(n).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function fmtInt(n) {
  return Math.round(num(n)).toLocaleString('ru-RU');
}
export function fmtPrice(n, currency = '₽') {
  return `${fmtInt(n)}${currency ? NBSP + currency : ''}`;
}

/** Склонение: plural(5, ['ступень','ступени','ступеней']). */
export function plural(n, forms) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

// ── Тексты ──────────────────────────────────────────────────────

export const normKey = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, '_');

/** Значения для подстановки в шаблоны: {лак}, {масло}, {площадь} и ключи доп. услуг. */
export function templateVars(totals, settings) {
  const cur = settings.currency;
  const vars = {
    'лак': fmtPrice(totals.price.lacquer.final, cur),
    'масло': fmtPrice(totals.price.oil.final, cur),
    'площадь': `${fmtArea(totals.area.total)}${NBSP}м²`,
    'выезд': fmtPrice(totals.travel || 0, cur),
    'покраска': fmtPrice(totals.stain || 0, cur),
  };
  for (const s of settings.services || []) {
    const key = normKey(s.key);
    if (key && !(key in vars)) vars[key] = fmtPrice(s.price, cur);
  }
  return vars;
}

/** Разбивает шаблон на части: обычный текст и подставленные значения. */
export function templateParts(body, vars) {
  const parts = [];
  const re = /\{([^{}\n]+)\}/g;
  let last = 0, m;
  const text = String(body ?? '');
  while ((m = re.exec(text))) {
    const key = normKey(m[1]);
    if (!(key in vars)) continue;
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ text: vars[key], key });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export function renderTemplate(body, vars) {
  return templateParts(body, vars).map((p) => p.text).join('');
}

/** Ключи подстановок, реально использованные в шаблоне. */
export function usedKeys(body, vars) {
  return [...new Set(templateParts(body, vars).filter((p) => p.key).map((p) => p.key))];
}
