import { html, useEffect, useMemo, useState } from '../js/vendor/preact-htm.js';
import { calcTotals, fmtPrice, materialMlPerM2, renderTemplate, templateVars, usedMaterials } from '../js/calc.js';
import { defaultDraft, newItem } from '../js/defaults.js';
import { loadSettings } from '../js/store.js';
import { template, uuid } from '../work/model.js';
import { geometryRows } from '../work/mix.js';

const parse = value => {
  const n=Number(String(value||'').trim().replace(',','.'));
  return Number.isFinite(n) && n>0?n:0;
};
const key='workshop.quick.v1';
const initial={mode:'surfaces',shape:'rect',length:'',width:'',diameter:'',area:'',qty:'1',coat:'lacquer',client:'',both:false};
function resume(){
  try { return {...initial,...JSON.parse(sessionStorage.getItem(key))}; }
  catch { return initial; }
}
export function QuickCalc({run,notify}) {
  const [settings]=useState(loadSettings);
  const [values,setValues]=useState(resume);
  const {mode,shape,length,width,diameter,area,qty,coat,client,both}=values;
  const patch=(k,v)=>setValues(old=>({...old,[k]:v}));
  const [textVisible,setTextVisible]=useState(false);
  useEffect(()=>{try {sessionStorage.setItem(key,JSON.stringify(values));} catch {}},[values]);
  const validQty=Number.isInteger(parse(qty)) && parse(qty)>=1 && parse(qty)<=999;
  const rub=n=>fmtPrice(n,settings.currency);
  const draft=useMemo(()=>{
    const d=defaultDraft(settings);
    const i=newItem(mode,shape,settings);
    i.qty=validQty?parse(qty):0; i.bothSides=both;
    if(shape==='rect') {i.l=parse(length);i.w=parse(width);}
    else if(shape==='circle') i.d=parse(diameter);
    else i.area=parse(area);
    d.mode=mode;d.coat=coat;d[mode]=[i];
    return d;
  },[settings,mode,shape,length,width,diameter,area,qty,coat,both]);
  const totals=useMemo(()=>calcTotals(draft,settings),[draft,settings]);
  const ready=Number.isFinite(totals.area.total) && totals.area.total>0 && Number.isSafeInteger(Math.round(totals.price[coat].final*100));
  function transfer(e) {
    if(!ready)return;
    try {
      const old=JSON.parse(localStorage.getItem('rc.draft.v1'));
      if(old && ([...(old.surfaces||[]),...(old.stairs||[])].some(i=>i.l||i.w||i.d||i.area||i.a||i.b||i.h||i.name||i.pts?.length)
        || Object.values(old.client||{}).some(Boolean) || Object.keys(old.services||{}).length || old.travel?.km || Object.keys(old.manual||{}).length)
        && !confirm('Заменить черновик подробного расчёта? Предыдущий можно будет вернуть.')) {
        e.preventDefault(); return;
      }
      sessionStorage.setItem('workshop.transfer',JSON.stringify({...draft,client:{...draft.client,name:client.trim()}}));
    } catch { e.preventDefault(); notify('Не удалось перенести размеры. Проверьте доступное место.'); }
  }
  const templates=settings.templates||[];
  const vars=templateVars(totals,settings);
  const text=renderTemplate(templates[0]?.body || 'Стоимость реставрации: лак — {лак}, масло — {масло}.',vars);
  const total=totals.price[coat].final;
  const costMaterials=usedMaterials(draft,settings.cost,coat).filter(m=>m.volume>0).map(m=>({
    id:'quick-'+m.id,name:m.name||'Материал',kind:m.kind,unit:'мл',
    quantity:Math.round(totals.area.total*materialMlPerM2(m)*100)/100,
    unitPriceRub:Number(m.price)/(Number(m.volume)*1000),source:'estimate'
  }));
  async function copyText() {
    try { await navigator.clipboard.writeText(text);notify('Текст скопирован'); }
    catch {notify('Копирование недоступно. Выделите текст в поле ниже.');setTextVisible(true);}
  }
  function createOrder() {
    if(!ready)return notify('Укажите размеры или площадь.');
    const id=uuid(),price=Math.round(total*100);
    const legacy={id:'quick-'+uuid(),source:'quick',label:'Быстрый расчёт',price,
      area:Math.round(totals.area.total*1000)/1000,geometry:geometryRows(draft),materials:costMaterials,
      currency:settings.currency||'₽'};
    const name=client.trim() || (mode==='stairs'?'Лестница':'Реставрация поверхности');
    run({id,rev:0},{kind:'details',title:name,type:mode==='stairs'?'Лестница':'Другая работа',
      workplace:'client',address:'',client:client.trim(),scheduled:'',note:'',
      legacy,stages:template()},'#projects/'+id);
  }
  return html`<div class="quick-head"><h1>Калькулятор</h1>
    <button class="text-action" onClick=${()=>{setValues(initial);setTextVisible(false);}}>Сбросить</button></div>
    <div class="tool-links">
      <a href="calculator.html#calc">Подробный расчёт</a>
      <a href=${ready?'#calculator/mix/'+totals.area.total:'#calculator/mix'}>Замес${ready?' по площади':''}</a>
    </div>
    <div class="editor quick">
      <div class="filters"><button aria-pressed=${mode==='surfaces'} onClick=${()=>patch('mode','surfaces')}>Поверхность</button>
        <button aria-pressed=${mode==='stairs'} onClick=${()=>patch('mode','stairs')}>Лестница</button></div>
      <div class="filters">
        ${[['rect','Прямоугольник'],['circle','Круг'],['custom','Площадь']].map(([key,label])=>
          html`<button key=${key} aria-label=${key==='custom'?'Известная площадь':label} aria-pressed=${shape===key} onClick=${()=>patch('shape',key)}>${label}</button>`)}
      </div>
      ${shape==='rect' ? html`<div class="pair">
        <label class="field-label">Длина, мм<input inputmode="decimal" value=${length} placeholder="1500" onInput=${e=>patch('length',e.target.value)}/></label>
        <label class="field-label">${mode==='stairs'?'Глубина':'Ширина'}, мм<input inputmode="decimal" value=${width} placeholder="600" onInput=${e=>patch('width',e.target.value)}/></label>
      </div>` : shape==='circle'?html`<label class="field-label">Диаметр, мм<input inputmode="decimal" value=${diameter} placeholder="1000" onInput=${e=>patch('diameter',e.target.value)}/></label>`
      :html`<label class="field-label">Площадь, м²<input inputmode="decimal" value=${area} placeholder="1,5" onInput=${e=>patch('area',e.target.value)}/></label>`}
      <div class="pair"><label class="field-label">Количество, шт.<input inputmode="numeric" type="number" min="1" max="999" step="1" value=${qty} onInput=${e=>patch('qty',e.target.value)}/></label>
      <label class="two-sides"><input type="checkbox" checked=${both} onChange=${e=>patch('both',e.target.checked)}/>Обе стороны</label></div>
      ${!validQty&&html`<p role="alert">Укажите от 1 до 999 целых изделий.</p>`}
      <div class="filters"><button aria-pressed=${coat==='lacquer'} onClick=${()=>patch('coat','lacquer')}>Лак</button>
        <button aria-pressed=${coat==='oil'} onClick=${()=>patch('coat','oil')}>Масло</button></div>
      <div class="quick-total" aria-live="polite"><small>Площадь · ${totals.area.total.toLocaleString('ru-RU',{maximumFractionDigits:3})} м²</small>
        <strong>${ready?rub(total):'Укажите размеры'}</strong>
        <span>${ready?(coat==='oil'?'Лак · '+rub(totals.price.lacquer.final):'Масло-воск · '+rub(totals.price.oil.final)):'Размеры в мм, площадь в м²'}</span></div>
      ${ready&&html`<a class="secondary full" href="calculator.html#quick" onClick=${transfer}>Перенести в подробный расчёт →</a>`}
      <label class="field-label">Название или клиент<input value=${client} onInput=${e=>patch('client',e.target.value)} placeholder="Например: столешница Анны"/></label>
      <button class="primary" disabled=${!ready} onClick=${createOrder}>Создать заказ по расчёту</button>
      <button class="secondary full" disabled=${!ready} onClick=${()=>setTextVisible(v=>!v)}>${textVisible?'Скрыть текст для клиента':'Показать текст для клиента'}</button>
      ${ready && textVisible && html`<div class="panel"><textarea class="quote-text" readOnly value=${text}></textarea>
        <button class="secondary full" onClick=${copyText}>Копировать текст</button></div>`}
    </div>`;
}
