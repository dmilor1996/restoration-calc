// Схема фигуры с нажимаемыми гранями и редактор «Своя форма» (рисование контура).

import { html, useState, useEffect, useRef, useMemo } from './vendor/preact-htm.js';
import { num, shapeOutline, shapeSides, faceArea, polyArea, measuredSideLength, measuredSideError, fitMeasuredPolygon, offsetLPolygon, solveOrthogonalPolygon, orthogonalGeometry, setPolyMeasurement, clearPolyMeasurements, fmtInt, fmtArea, fmtNum } from './calc.js?v=12';
import { Icon, cleanNum } from './ui.js';

const GHOST = {
  rect: { shape: 'rect', l: 2, w: 1 },
  trap: { shape: 'trap', a: 0.6, b: 1, h: 2 },
  poly: { shape: 'poly', pts: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 3 }, { x: 0, y: 3 }] },
};

const SIDE_NAME = { t: 'Верхняя грань', r: 'Правая грань', b: 'Нижняя грань', l: 'Левая грань' };

/** Угол подписи вдоль стороны, чтобы текст не оказывался вверх ногами. */
function labelAngle(dx, dy) {
  let a = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (a > 90) a -= 180;
  if (a <= -90) a += 180;
  return a;
}

/** Схема на карточке позиции: нажатие на грань включает или выключает торец. */
export function Diagram({ item, onToggle }) {
  const W = 240, H = 140, PX = 30, PY = 26;
  const bw = W - PX * 2, bh = H - PY * 2;
  const cx = W / 2, cy = H / 2;
  const area = faceArea(item);
  const sides = shapeSides(item);

  const edgeProps = (id, on) => ({
    role: 'switch', tabindex: 0, 'aria-checked': on ? 'true' : 'false',
    onClick: () => onToggle(id),
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(id); } },
  });

  if (item.shape === 'circle') {
    const r = Math.min(bw, bh) / 2 + 8;
    const on = !!sides[0]?.on;
    return html`
      <svg class=${'diagram' + (area ? '' : ' is-ghost')} viewBox="0 0 ${W} ${H}" role="group" aria-label="Схема: нажмите на край, чтобы учесть торец">
        <circle class="diagram__fill" cx=${cx} cy=${cy} r=${r} />
        <circle class=${'edge' + (on ? ' is-on' : '')} cx=${cx} cy=${cy} r=${r} fill="none" />
        <circle class="edge-hit" cx=${cx} cy=${cy} r=${r} fill="none" aria-label="Торец по окружности" ...${edgeProps('c', on)} />
        <text class="diagram__center" x=${cx} y=${cy + 4} text-anchor="middle">${area ? '⌀ ' + fmtInt(item.d) : 'диаметр'}</text>
      </svg>`;
  }

  let o = shapeOutline(item);
  const ghost = !o.valid;
  if (ghost) o = shapeOutline(GHOST[item.shape] || GHOST.rect);
  const xs = o.pts.map((p) => p.x), ys = o.pts.map((p) => p.y);
  const minx = Math.min(...xs), miny = Math.min(...ys);
  const lx = Math.max(...xs) - minx || 1, ly = Math.max(...ys) - miny || 1;
  const s = Math.min(bw / lx, bh / ly);
  const dw = Math.min(bw, Math.max(lx * s, 64)), dh = Math.min(bh, Math.max(ly * s, 40));
  const P = o.pts.map((p) => [cx - dw / 2 + ((p.x - minx) / lx) * dw, cy - dh / 2 + ((p.y - miny) / ly) * dh]);
  const sign = Math.sign(polyArea(P.map(([x, y]) => ({ x, y })))) || 1;
  const byId = Object.fromEntries(sides.map((sd) => [sd.id, sd]));

  const lines = o.ids.map((id, i) => {
    const a = P[i], b = P[(i + 1) % P.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const real = ghost && item.shape === 'poly' ? null : byId[id];
    return {
      id, a, b, on: !!real?.on, px: len,
      text: !ghost && real?.len ? fmtInt(real.len) : '',
      lx: (a[0] + b[0]) / 2 + (sign * dy / len) * 11,
      ly: (a[1] + b[1]) / 2 + (sign * -dx / len) * 11,
      angle: labelAngle(dx, dy),
      name: SIDE_NAME[id] || `Сторона ${i + 1}`,
    };
  });

  return html`
    <svg class=${'diagram' + (ghost ? ' is-ghost' : '')} viewBox="0 0 ${W} ${H}" role="group" aria-label="Схема: нажмите на грань, чтобы учесть торец">
      <polygon class="diagram__fill" points=${P.map((p) => p.join(',')).join(' ')} />
      ${lines.map((ln) => html`
        <line class=${'edge' + (ln.on ? ' is-on' : '')} x1=${ln.a[0]} y1=${ln.a[1]} x2=${ln.b[0]} y2=${ln.b[1]} />`)}
      ${lines.map((ln) => (ln.text && (item.shape !== 'poly' || ln.px > 24) ? html`
        <text class=${'diagram__dim' + (ln.on ? ' is-on' : '')} x=${ln.lx} y=${ln.ly} text-anchor="middle" dominant-baseline="central"
          transform="rotate(${ln.angle} ${ln.lx} ${ln.ly})">${ln.text}</text>` : null))}
      ${lines.map((ln) => html`
        <line class="edge-hit" x1=${ln.a[0]} y1=${ln.a[1]} x2=${ln.b[0]} y2=${ln.b[1]} aria-label=${ln.name} ...${edgeProps(ln.id, ln.on)} />`)}
    </svg>`;
}

// ── Редактор «Своя форма» ───────────────────────────────────────

const EW = 640, EH = 460, EP = 64;

const OFFSET_FIELDS = [
  'Нижняя ширина (1–2)', 'Левая длина (2–3)', 'Смещение вправо', 
  'Верхняя длина (5–6)', 'Правая ширина (6–7)', 'Смещение вниз',
];
const OFFSET_PREVIEW = ['40','90','20','180','60','10'];
const PRESETS = [
  { label: 'Забежная ступень', pts: [[0, 415], [0, 0], [985, 0], [985, 110]] },
  { label: 'Г-образная', pts: [[0, 0], [2400, 0], [2400, 600], [600, 600], [600, 1800], [0, 1800]] },
  { label: 'П-образная', pts: [[0, 0], [3000, 0], [3000, 1800], [2400, 1800], [2400, 600], [600, 600], [600, 1800], [0, 1800]] },
  { label: 'Со срезом', pts: [[0, 0], [1700, 0], [2000, 300], [2000, 800], [0, 800]] },
  { label: 'С вырезом', pts: [[0, 0], [2000, 0], [2000, 600], [1400, 600], [1400, 300], [600, 300], [600, 600], [0, 600]] },
  { label: '4 угла', pts: [[0, 0], [1000, 150], [1000, 650], [0, 400]] },
  { label: 'Треугольник', pts: [[0, 0], [1000, 0], [0, 800]] },
];

function fitView(pts, room) {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  if (room || !pts.length) { xs.push(0, room?.w || 3000); ys.push(0, room?.h || 2000); }
  const minx = Math.min(...xs), miny = Math.min(...ys);
  const bw = Math.max(Math.max(...xs) - minx, 200), bh = Math.max(Math.max(...ys) - miny, 200);
  const s = Math.min((EW - EP * 2) / bw, (EH - EP * 2) / bh);
  return { s, ox: (EW - bw * s) / 2 - minx * s, oy: (EH - bh * s) / 2 - miny * s };
}
const toS = (v, p) => [v.ox + p.x * v.s, v.oy + p.y * v.s];
const toW = (v, x, y) => ({ x: (x - v.ox) / v.s, y: (y - v.oy) / v.s });

/** Поле, которое применяет значение по Enter или при выходе из него. */
function CommitNum({ value, onCommit, suffix, label, aria }) {
  const [text, setText] = useState(null);
  const shown = text ?? String(Math.round(value));
  const commit = () => {
    if (text !== null && text !== '' && num(text) !== Math.round(value)) onCommit(num(text));
    setText(null);
  };
  return html`
    <label class="field field--commit">
      ${label ? html`<span class="field__label">${label}</span>` : null}
      <span class="field__box">
        <input type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" value=${shown} aria-label=${aria || label}
          onFocus=${(e) => { setText(String(Math.round(value))); const el = e.target; requestAnimationFrame(() => el.select()); }}
          onInput=${(e) => { const v = cleanNum(e.target.value); if (v !== e.target.value) e.target.value = v; setText(v); }}
          onKeyDown=${(e) => { if (e.key === 'Enter') e.target.blur(); }}
          onBlur=${commit} />
        ${suffix ? html`<span class="field__suffix">${suffix}</span>` : null}
      </span>
    </label>`;
}

export function PolyEditor({ item, title, onSave, onClose }) {
  const [sketch, setPts] = useState(() => (item.pts || []).map((p) => ({ x: num(p.x), y: num(p.y), e: !!p.e, ...(Number.isFinite(p.m) && p.m > 0 ? { m: p.m } : {}) })));
  const [offsetDims, setOffsetDims] = useState(() => Array.isArray(item.pts?.[0]?.offsetDims) && item.pts[0].offsetDims.length === 6 ? [...item.pts[0].offsetDims] : null);
  const offsetMode = offsetDims !== null;
  const [drawing, setDrawing] = useState(() => (item.pts || []).length < 3);
  const [strict, setStrict] = useState(() => item.pts?.[0]?.ortho === true || !(item.pts || []).length);
  const [gridSnap, setGridSnap] = useState(true);
  const strictResult = useMemo(() => strict && !drawing && !offsetMode && sketch.length >= 4 ? orthogonalGeometry(sketch) : null, [strict, drawing, offsetMode, sketch]);
  const offsetExact = useMemo(() => offsetMode ? offsetLPolygon(offsetDims, sketch) : null, [offsetDims, sketch]);
  const orthogonal = useMemo(() => !offsetMode && !strict ? solveOrthogonalPolygon(sketch) : null, [offsetMode, strict, sketch]);
  const pts = useMemo(() => offsetMode ? (offsetExact || offsetLPolygon(OFFSET_PREVIEW, sketch)) : (strict ? (strictResult?.pts || sketch) : (orthogonal || fitMeasuredPolygon(sketch))), [sketch, offsetMode, offsetExact, orthogonal, strict, strictResult]);
  const [sel, setSel] = useState(null);
  const [hi, setHi] = useState(null);
  const [snap, setSnap] = useState(10);

  const [, redraw] = useState(0);
  const svgRef = useRef(null);
  const drag = useRef(null);
  const room = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.documentElement.classList.add('is-locked');
    return () => { document.removeEventListener('keydown', onKey); document.documentElement.classList.remove('is-locked'); };
  }, []);

  // Пока рисуем или тянем точку, масштаб не меняется — иначе фигура «убегает» из-под пальца.
  if (drawing && !room.current) room.current = fitView(pts, { w: 3000, h: 2000 });
  if (!drawing) room.current = null;
  const view = drag.current?.view || room.current || fitView(pts);

  const n = pts.length;
  const hasMeasures = pts.some((p) => Number.isFinite(p.m) && p.m > 0);
  const mismatch = measuredSideError(pts);
  const S = pts.map((p) => toS(view, p));
  const strictInvalid = strict && !offsetMode && !drawing && (!strictResult || !strictResult.valid);
  const area = n >= 3 && !(strict && drawing) && (!offsetMode || offsetExact) && !strictInvalid ? Math.abs(polyArea(pts)) / 1e6 : 0;
  const sign = Math.sign(polyArea(S.map(([x, y]) => ({ x, y })))) || 1;
  const sides = n >= 2 ? pts.map((p, i) => {
    const q = pts[(i + 1) % n], a = S[i], b = S[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], px = Math.hypot(dx, dy) || 1;
    return {
      i, a, b, px, len: measuredSideLength(p, q), measured: Number.isFinite(p.m) && p.m > 0, on: !!p.e,
      mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2,
      nx: (sign * dy) / px, ny: (sign * -dx) / px, angle: labelAngle(dx, dy),
    };
  }).filter((sd) => strict && drawing ? sd.i < n-1 : n >= 3 || sd.i === 0) : [];
  const labels = [];
  for(const sd of sides){
    const text=(sd.i+1)+'–'+((sd.i+1)%n+1)+' · '+fmtInt(sd.len);
    const width=text.length*7+12, height=20;
    let chosen=null;
    for(const distance of [22,38,55,72,90]){
      for(const along of [0,-0.22,0.22,-0.38,0.38]){
        const x=sd.mx+sd.nx*distance+(sd.b[0]-sd.a[0])*along;
        const y=sd.my+sd.ny*distance+(sd.b[1]-sd.a[1])*along;
        if(x-width/2<3||x+width/2>EW-3||y-height/2<3||y+height/2>EH-3)continue;
        if(S.some(([vx,vy])=>Math.abs(vx-x)<width/2+14&&Math.abs(vy-y)<height/2+14))continue;
        if(labels.some(l=>Math.abs(l.x-x)<(l.width+width)/2+4&&Math.abs(l.y-y)<height+4))continue;
        chosen={x,y,width,text,sd};break;
      }
      if(chosen)break;
    }
    labels.push(chosen||{x:Math.max(width/2+3,Math.min(EW-width/2-3,sd.mx+sd.nx*24)),y:Math.max(12,Math.min(EH-12,sd.my+sd.ny*24)),width,text,sd});
  }
  const perimeter = n >= 3 && !(strict && drawing) && (!offsetMode || offsetExact) ? sides.reduce((s, sd) => s + sd.len, 0) : 0;

  // Сетка
  const gridStep = [1, 2, 5, 10, 20, 50, 100, 200, 500].map(k=>k*snap).find(g=>g*view.s>=22) || 500*snap;
  const w0 = toW(view, 0, 0), w1 = toW(view, EW, EH);
  const grid = [];
  for (let x = Math.ceil(w0.x / gridStep) * gridStep; x <= w1.x && grid.length < 200; x += gridStep) grid.push(['v', view.ox + x * view.s]);
  for (let y = Math.ceil(w0.y / gridStep) * gridStep; y <= w1.y && grid.length < 400; y += gridStep) grid.push(['h', view.oy + y * view.s]);

  const pointer = (e) => {
    const svg = svgRef.current;
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const local = p.matrixTransform(svg.getScreenCTM().inverse());
    return [local.x, local.y];
  };
  const snapW = (p) => {
    const step=gridSnap?gridStep:snap;
    return {x:Math.round(p.x/step)*step,y:Math.round(p.y/step)*step};
  };
  const nextOrthogonal=(ps,w)=>{
    const a=ps[ps.length-1]; if(!a)return w;
    const prev=ps[ps.length-2];
    const horizontal=prev?Math.abs(a.y-prev.y)>Math.abs(a.x-prev.x):Math.abs(w.x-a.x)>=Math.abs(w.y-a.y);
    return horizontal?{x:w.x,y:a.y}:{x:a.x,y:w.y};
  };
  const closedSketch=(ps)=>{
    if(!strict||ps.length<3)return ps;
    const first=ps[0],last=ps[ps.length-1],prev=ps[ps.length-2];
    if(first.x===last.x&&first.y===last.y)return ps.slice(0,-1);
    const incomingHorizontal=Math.abs(last.x-prev.x)>Math.abs(last.y-prev.y);
    if(ps.length%2===0){
      // An even number of corners needs a single closing edge.
      const adjusted=incomingHorizontal?{...last,x:first.x}:{...last,y:first.y};
      if(adjusted.x===prev.x&&adjusted.y===prev.y)return ps;
      return [...ps.slice(0,-1),adjusted];
    }
    // An odd number needs one more corner, unless the last point is redundant.
    const elbow=incomingHorizontal?{x:last.x,y:first.y}:{x:first.x,y:last.y};
    if((elbow.x===last.x&&elbow.y===last.y)||(elbow.x===first.x&&elbow.y===first.y))return ps.slice(0,-1);
    return [...clearPolyMeasurements(ps,[ps.length-1]),{...elbow,e:false}];
  };
  const moveOrthogonal=(ps,i,w)=>{
    const n=ps.length,old=ps[i],prev=(i-1+n)%n,next=(i+1)%n;
    if(n<4)return ps;
    return ps.map((p,j)=>{
      if(j===i)return {...p,...w};
      if(j===prev||j===next)return Math.abs(p.x-old.x)<0.001?{...p,x:w.x}:{...p,y:w.y};
      return p;
    });
  };

  const finishDrawing = () => { if(strict)setPts(ps=>closedSketch(ps)); setDrawing(false); setSel(null); };
  const onVertexDown = (i) => (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (offsetMode) return;
    if (drawing && i === 0 && n >= 3) { finishDrawing(); return; }
    if (strict && drawing) return;
    svgRef.current.setPointerCapture?.(e.pointerId);
    drag.current = { i, view, base: pts };
    setSel(i);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = pointer(e);
    const w = snapW(toW(d.view, x, y));
    setPts(() => {
      const ps = d.base;
      if(strict) return moveOrthogonal(ps,d.i,w);
      // «Прилипание» к другим углам по горизонтали и вертикали — так проще держать прямые углы.
      const tol = 9 / d.view.s;
      for (const [j, q] of ps.entries()) {
        if (j === d.i) continue;
        if (Math.abs(q.x - w.x) < tol) w.x = q.x;
        if (Math.abs(q.y - w.y) < tol) w.y = q.y;
      }
      if (ps[d.i].x === w.x && ps[d.i].y === w.y) return ps;
      return ps.map((p, j) => (j === d.i ? { ...p, x: w.x, y: w.y } : p));
    });
  };
  const onUp = () => { if (drag.current) { drag.current = null; redraw((v) => v + 1); } };
  const onCanvasDown = (e) => {
    if (!drawing) { setSel(null); return; }
    const [x, y] = pointer(e);
    const w = snapW(toW(view, x, y));
    setSel(sketch.length);
    setPts(ps=>{
      const p=strict?nextOrthogonal(ps,w):w, last=ps[ps.length-1];
      if(last&&last.x===p.x&&last.y===p.y)return ps;
      return [...clearPolyMeasurements(ps,[ps.length-1]),{...p,e:false}];
    });
  };
  const insertAfter = (i) => {
    const p = pts[i], q = pts[(i + 1) % n];
    const m = snapW({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    const clean = clearPolyMeasurements(pts, [i]);
    setPts([...clean.slice(0, i + 1), { ...m, e: p.e }, ...clean.slice(i + 1)]);
    setSel(i + 1);
  };
  const removeSel = () => { setPts(clearPolyMeasurements(pts, [(sel - 1 + n) % n]).filter((_, j) => j !== sel)); setSel(null); };
  const applyPreset = (preset) => {
    setOffsetDims(null);
    setStrict(["Г-образная","П-образная","С вырезом"].includes(preset.label));
    setPts(preset.pts.map(([x, y]) => ({ x, y, e: false })));
    setDrawing(false);
    setSel(null);
  };
  const applyOffset = () => { setStrict(true); setOffsetDims(Array(6).fill('')); setPts(offsetLPolygon(OFFSET_PREVIEW)); setDrawing(false); setSel(null); };
  const clear = () => { setOffsetDims(null); setPts([]); setSel(null); room.current = null; setDrawing(true); };
  const setCoord = (key) => (v) => setPts((ps) => strict ? moveOrthogonal(pts,sel,{x:pts[sel].x,y:pts[sel].y,[key]:v}) : fitMeasuredPolygon(ps).map((p, j) => (j === sel ? { ...p, [key]: v } : p)));
  const toggleEdge = (i) => setPts((ps) => ps.map((p, j) => (j === i ? { ...p, e: !p.e } : p)));
  const allOn = n >= 3 && pts.every((p) => p.e);

  const save = () => {
    const minx = Math.min(...pts.map((p) => p.x)), miny = Math.min(...pts.map((p) => p.y));
    if ((offsetMode && !offsetExact)||strictInvalid) return;
    onSave(pts.map((p, i) => ({ x: Math.round((p.x - minx) * 10) / 10, y: Math.round((p.y - miny) * 10) / 10, e: !!p.e, ...(Number.isFinite(p.m) && p.m > 0 ? { m: p.m } : {}), ...(i===0 ? {ortho:strict} : {}), ...(offsetMode && i === 0 ? { offsetDims: [...offsetDims] } : {}) })));
  };

  const hint = offsetMode ? 'Шесть размеров в сантиметрах. Остальные стороны вычисляются автоматически.' : drawing
    ? (n < 3 ? 'Нажимайте на поле, чтобы поставить углы фигуры по порядку' : 'Продолжайте ставить углы или нажмите «Готово» — фигура замкнётся')
    : strict ? 'Только горизонталь и вертикаль. Углы и замеры остаются независимыми.' : 'Тяните углы, «+» добавляет угол на стороне. Вводите замеры в списке сторон';

  return html`
    <div class="modal" role="dialog" aria-modal="true" aria-label="Своя форма">
      <div class="modal__box">
        <header class="modal__head">
          <div><span class="eyebrow">Своя форма</span><h2>${title}</h2></div>
          <button type="button" class="icon-btn" aria-label="Закрыть" onClick=${onClose}>${Icon.x()}</button>
        </header>

        <div class="modal__body pe">
          <div class="pe__main">
            <div class="chips chips--scroll">
              <span class="chips__label">Заготовка</span>
              <button type="button" class=${'chip' + (drawing ? ' is-on' : '')} onClick=${clear}>С нуля</button>
              <button type="button" class=${'chip' + (offsetMode ? ' is-on' : '')} onClick=${applyOffset}>Г-образная со смещением</button>
              ${PRESETS.map((p) => html`<button type="button" class="chip" onClick=${() => applyPreset(p)}>${p.label}</button>`)}
            </div>

            ${!offsetMode ? html`<div class="pe__tools pe__mode"><div class="chips">
              <button type="button" class=${'chip'+(!strict?' is-on':'')} aria-pressed=${!strict?'true':'false'} onClick=${()=>setStrict(false)}>Свободно</button>
              <button type="button" class=${'chip'+(strict?' is-on':'')} aria-pressed=${strict?'true':'false'} onClick=${()=>{setStrict(true);setSel(null);}}>90° · прямые углы</button>
              <button type="button" class=${'chip'+(gridSnap?' is-on':'')} aria-pressed=${gridSnap?'true':'false'} onClick=${()=>setGridSnap(v=>!v)}>К клеткам</button>
            </div></div>` : null}
            <svg ref=${svgRef} class=${'pe__svg' + (drawing ? ' is-drawing' : '')} viewBox="0 0 ${EW} ${EH}"
              onPointerDown=${onCanvasDown} onPointerMove=${onMove} onPointerUp=${onUp} onPointerCancel=${onUp}>
              ${grid.map(([dir, v]) => (dir === 'v'
                ? html`<line class="pe__grid" x1=${v} y1="0" x2=${v} y2=${EH} />`
                : html`<line class="pe__grid" x1="0" y1=${v} x2=${EW} y2=${v} />`))}
              ${n >= 3 && !(strict && drawing) ? html`<polygon class="pe__fill" points=${S.map((p) => p.join(',')).join(' ')} />` : null}
              ${sides.map((sd) => html`
                <line class=${'pe__side' + (sd.on ? ' is-on' : '') + (hi === sd.i ? ' is-hi' : '')}
                  x1=${sd.a[0]} y1=${sd.a[1]} x2=${sd.b[0]} y2=${sd.b[1]} />`)}
              ${!strict && !offsetMode && !drawing && n >= 3 ? sides.map((sd) => (sd.px > 46 ? html`
                <g class="pe__add" onPointerDown=${(e) => { e.stopPropagation(); insertAfter(sd.i); }}>
                  <circle cx=${sd.mx} cy=${sd.my} r="16" fill="transparent" />
                  <circle class="pe__add-dot" cx=${sd.mx} cy=${sd.my} r="8" />
                  <path d="M${sd.mx - 4} ${sd.my}h8M${sd.mx} ${sd.my - 4}v8" />
                </g>` : null)) : null}
              ${offsetMode ? html`<g stroke="currentColor" stroke-dasharray="4 3" fill="none"><path d=${'M'+S[7][0]+' '+(S[3][1]-22)+'H'+S[3][0]}/><path d=${'M'+(S[3][0]+25)+' '+S[3][1]+'V'+S[7][1]}/></g><g class="pe__len"><text x=${(S[7][0]+S[3][0])/2} y=${S[3][1]-26} text-anchor="middle">C${offsetExact ? ' '+fmtInt(num(offsetDims[2])*10) : ''}</text><text x=${S[3][0]+30} y=${(S[3][1]+S[7][1])/2}>F${offsetExact ? ' '+fmtInt(num(offsetDims[5])*10) : ''}</text></g>` : null}
              ${(!offsetMode || offsetExact) ? labels.map(l=>html`<g class="pe__dim-badge" pointer-events="none">
                <rect x=${l.x-l.width/2} y=${l.y-10} width=${l.width} height="20" rx="5"/>
                <text x=${l.x} y=${l.y} text-anchor="middle" dominant-baseline="central">${l.text}</text>
              </g>`) : null}
              ${S.map(([x, y], i) => html`
                <g class=${'pe__pt' + (sel === i ? ' is-sel' : '') + (drawing && i === 0 && n >= 3 ? ' is-close' : '')}
                  onPointerDown=${onVertexDown(i)}>
                  <circle cx=${x} cy=${y} r="20" fill="transparent" />
                  <circle class="pe__pt-dot" cx=${x} cy=${y} r="7.5" />
                  <text x=${x} y=${y} dominant-baseline="central" text-anchor="middle">${i + 1}</text>
                </g>`)}
            </svg>

            <p class="pe__hint">${hint}<i>Клетка — ${fmtInt(gridStep)} мм</i></p>

            ${!offsetMode ? html`<div class="pe__tools">
              <div class="chips">
                <span class="chips__label">Шаг</span>
                ${[10, 50, 100].map((v) => html`
                  <button type="button" class=${'chip chip--num' + (snap === v ? ' is-on' : '')} onClick=${() => setSnap(v)}>${v} мм</button>`)}
              </div>
              ${drawing && n >= 3 ? html`
                <button type="button" class="btn btn--primary btn--sm" onClick=${finishDrawing}>${Icon.check()}<span>Замкнуть</span></button>` : null}
            </div>` : null}
          </div>

          <div class="pe__aside">
            ${sel !== null && pts[sel] ? html`
              <div class="pe__point">
                <span class="eyebrow">Угол ${sel + 1}</span>
                <div class="pe__point-row">
                  <${CommitNum} label="По горизонтали" suffix="мм" value=${pts[sel].x} onCommit=${setCoord('x')} />
                  <${CommitNum} label="По вертикали" suffix="мм" value=${pts[sel].y} onCommit=${setCoord('y')} />
                  <button type="button" class="icon-btn" aria-label="Удалить угол" title="Удалить угол" disabled=${strict || n <= 3} onClick=${removeSel}>${Icon.trash()}</button>
                </div>
              </div>` : null}

            ${offsetMode ? html`<div class="pe__list">
              <span class="eyebrow">Исходные размеры · см</span>
              ${OFFSET_FIELDS.map((label,i)=>html`<label class="field" key=${i}><span class="field__label">${label}${i===2?' (C)':i===5?' (F)':''}</span><span class="field__box">
                <input type="text" inputmode="decimal" autocomplete="off" data-testid=${'offset-dim-'+i} aria-label=${label} value=${offsetDims[i]} onInput=${e=>{const v=cleanNum(e.currentTarget.value,true);setOffsetDims(ds=>ds.map((old,j)=>i===j?v:old));}}/><span class="field__suffix">см</span>
              </span></label>`)}
              ${!offsetExact ? html`<p class="pe__hint" role="status">Заполните шесть размеров. Смещение вниз должно быть меньше обеих вертикальных длин.</p>` : html`<p class="pe__hint">Все стороны рассчитаны. Ниже — длины в мм и выбор торцов.</p>`}
            </div>` : null}
            <div class="pe__list-head">
              <span class="eyebrow">Стороны</span>
              ${n >= 3 ? html`
                <button type="button" class="link-btn" onClick=${() => setPts((ps) => ps.map((p) => ({ ...p, e: !allOn })))}>${allOn ? 'Снять все торцы' : 'Все торцы'}</button>` : null}
            </div>
            ${!offsetMode && n >= 3 ? html`<p class="pe__hint">Замеры v11: введите длины в пустые поля. Серые числа ≈ — оценки по чертежу. Галочка означает сохранённый замер. У прямоугольных контуров недостающие стороны вычисляются, если данных достаточно. Перетаскивание углов не меняет замеры. В режиме 90° для изменения числа углов начните новый контур.</p>
              ${orthogonal || strictResult?.exact ? html`<p class="pe__hint">Прямые углы сохранены; размеры вычислены.</p>` : null}
              ${strictInvalid ? html`<p class="pe__hint" role="alert">Контур не замыкается под 90°. Проверьте длины и число углов. Замеры сохранены; площадь не рассчитывается до исправления.</p>` : null}
              ${hasMeasures ? html`<button type="button" class="link-btn" onClick=${() => setPts((ps) => clearPolyMeasurements(strict ? (strictResult?.pts || ps) : fitMeasuredPolygon(ps), ps.map((_, i) => i)))}>Сбросить замеры</button>` : null}
              ${mismatch > 2 ? html`<p class="pe__hint" role="status">Размеры не совпадают с контуром (до ${fmtNum(mismatch, 1)} мм). Проверьте форму; замеры не изменены.</p>` : null}` : null}
            ${n < 3 || (strict && drawing) ? html`<p class="pe__empty">Выберите заготовку сверху или нарисуйте фигуру по углам.</p>` : html`
              <div class="pe__list">
                ${sides.map((sd) => html`
                  <div class=${'pe__row' + (hi === sd.i ? ' is-hi' : '')} key=${sd.i}
                    onPointerEnter=${() => setHi(sd.i)} onPointerLeave=${() => setHi(null)}>
                    <span class="pe__row-no">${sd.i + 1}–${((sd.i + 1) % n) + 1}${sd.measured ? " ✓" : ""}</span>
                    ${offsetMode ? html`<span>${offsetExact ? fmtInt(sd.len)+' мм' : '—'}</span>` : html`<label class="field field--commit"><span class="field__box">
                      <input type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next"
                        aria-label=${'Длина стороны ' + (sd.i + 1)} data-testid=${'poly-side-' + sd.i}
                        value=${sd.measured ? String(pts[sd.i].m) : ''}
                        placeholder=${((orthogonal || strictResult?.exact) ? 'расч. ' : '≈ ') + fmtInt(sd.len)}
                        onInput=${(e) => {
                          const value = cleanNum(e.currentTarget.value);
                          if (e.currentTarget.value !== value) e.currentTarget.value = value;
                          setPts((ps) => setPolyMeasurement(ps, sd.i, value));
                          setDrawing(false);
                          setSel(null);
                        }} />
                      <span class="field__suffix">мм</span>
                    </span></label>`}
                    <button type="button" class=${'chip' + (sd.on ? ' is-on' : '')} aria-pressed=${sd.on ? 'true' : 'false'}
                      onClick=${() => toggleEdge(sd.i)}>Торец</button>
                  </div>`)}
              </div>`}
          </div>
        </div>

        <footer class="modal__foot">
          <div class="pe__stats">
            <div><span>${hasMeasures && !orthogonal && !strictResult?.exact ? "Площадь ≈" : "Площадь"}</span><b>${strictInvalid || (offsetMode && !offsetExact) ? '—' : fmtArea(area)}<small>м²</small></b></div>
            <div><span>Периметр</span><b>${offsetMode && !offsetExact ? '—' : fmtNum(perimeter / 1000, 2)}<small>м</small></b></div>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn--ghost" onClick=${onClose}>Отмена</button>
            <button type="button" class="btn btn--primary" disabled=${n < 3 || (!(strict && drawing) && !(area > 0))} onClick=${strict && drawing ? finishDrawing : save}>Готово</button>
          </div>
        </footer>
      </div>
    </div>`;
}
