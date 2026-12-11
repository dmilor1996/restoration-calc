import { html, useState } from '../js/vendor/preact-htm.js';
import { Filters } from './components.js';
import { Icon } from './icons.js';
import { uuid, check } from '../work/model.js';
import { groups, units, loadStock, saveStock, adjust } from '../work/stock.js';

const amount=(i,n=i.amount)=>n.toLocaleString('ru-RU')+' '+i.unit;
const low=i=>i.amount<=i.minimum;
const parse=s=>{
  check(/^\d+([.,]\d{1,3})?$/.test(s.trim()),'Укажите количество до трёх знаков после запятой.');
  return Number(s.trim().replace(',','.'));
};

export function Workshop({reportError}){
  const [items,setItems]=useState(()=>{try{return loadStock();}catch{return null;}});
  const [filter,setFilter]=useState('Все'),[query,setQuery]=useState('');
  const [draft,edit]=useState(null),[opened,open]=useState('');
  if(!items)return html`<h1>Мастерская</h1><a href="#shop/recipes">Материалы для замеса</a><p role="alert">Не удалось прочитать склад. Записи сохранены без изменений.</p>`;
  const item=items.find(i=>i.id===opened);
  const shown=items.filter(i=>(filter==='Все'||filter===i.group||filter==='Купить'&&low(i))&&
    (i.title+' '+i.place).toLowerCase().includes(query.trim().toLowerCase()));
  function commit(next){
    check(JSON.stringify(items)===JSON.stringify(loadStock()),'Склад изменился. Откройте раздел заново.');
    saveStock(next);setItems(next);edit(null);
  }
  function submit(e){
    e.preventDefault();
    try {
      const f=Object.fromEntries(new FormData(e.currentTarget));
      check(f.title.trim(),'Введите название.');
      const updated={...draft,title:f.title.trim(),place:f.place.trim(),group:f.group,minimum:parse(f.minimum)};
      if(!item){updated.amount=parse(f.amount);updated.unit=f.unit;}
      commit([updated,...items.filter(i=>i.id!==updated.id)]);
      open(updated.id);
    } catch(err){reportError(err);}
  }
  function movement(e){
    e.preventDefault();
    const form=e.currentTarget;
    try {
      const value=parse(form.elements.count.value);
      const delta=e.submitter?.value==='out'?-value:value;
      const next=adjust(item,delta);
      commit(items.map(i=>i===item?next:i));
      form.reset();
    } catch(err){reportError(err);}
  }
  if(draft)return html`<button class="back" onClick=${()=>edit(null)}>← Отмена</button>
    <h1>${item?'Изменить позицию':'Новая позиция'}</h1>
    <form class="editor" onSubmit=${submit}>
      <label class="field-label">Название<input name="title" required maxlength="120" defaultValue=${draft.title}/></label>
      <label class="field-label">Группа<select name="group" defaultValue=${draft.group}>${groups.map(g=>html`<option value=${g} selected=${draft.group===g}>${g}</option>`)}</select></label>
      ${!item&&html`<div class="pair"><label class="field-label">Остаток<input name="amount" inputmode="decimal" required defaultValue="0"/></label>
      <label class="field-label">Единица<select name="unit">${units.map(u=>html`<option value=${u}>${u}</option>`)}</select></label></div>`}
      <label class="field-label">Купить при остатке до включительно${item?' ('+item.unit+')':''}<input name="minimum" inputmode="decimal" required defaultValue=${draft.minimum}/></label>
      <label class="field-label">Место хранения<input name="place" maxlength="120" defaultValue=${draft.place}/></label>
      <button class="primary">Сохранить позицию</button>
      ${item&&html`<button type="button" class="secondary" onClick=${()=>{if(confirm('Удалить позицию и её историю?'))try{commit(items.filter(i=>i!==item));open('');}catch(e){reportError(e);}}}>Удалить позицию</button>`}
    </form>`;
  if(item)return html`<button class="back" onClick=${()=>open('')}>← Склад</button>
    <h1>${item.title}</h1><div class="quick-total"><small>${item.group} · ${item.place||'На складе'}</small>
    <strong>${amount(item)}</strong><span>${low(item)?'Пора купить · ':''}Минимум ${amount(item,item.minimum)}</span></div>
    <form class="editor spaced" onSubmit=${movement}>
      <label class="field-label">Количество, ${item.unit}<input required name="count" inputmode="decimal" placeholder="0"/></label>
      <div class="pair"><button class="secondary" value="out">Списать</button><button class="primary" value="in">Пополнить</button></div>
    </form><button class="text-action" onClick=${()=>edit(item)}>Изменить позицию</button>
    ${item.log.length>0&&html`<div class="panel"><h2>Движение</h2><dl class="facts">${item.log.map(e=>html`<div><dt>${new Date(e.at).toLocaleString('ru-RU')}</dt><dd>${e.delta>0?'+':''}${amount(item,e.delta)}</dd></div>`)}</dl></div>`}`;
  return html`<h1>Мастерская</h1><div class="tool-links"><a href="#shop/recipes">Материалы для замеса</a><a href="#calculator/mix">Замес</a></div>
    <div class="stock-heading"><h2>Склад</h2><button class="text-action" onClick=${()=>edit({id:uuid(),group:groups[0],title:'',place:'',minimum:0,log:[]})}>+ Добавить позицию</button></div>
    ${items.length?html`<input class="lookup" type="search" placeholder="Название или место хранения" aria-label="Поиск по складу" value=${query} onInput=${e=>setQuery(e.target.value)}/>
    <div class="spaced"><${Filters} options=${['Все',...groups,'Купить'].map(g=>[g,g])} value=${filter} onChange=${setFilter}/></div>
    <div class="rows">${shown.map(i=>html`<button class="row" key=${i.id} onClick=${()=>open(i.id)}>
      <span class="tile"><${Icon} name=${i.group===groups[1]?'sander':'can'} size=${30}/></span>
      <span class="row-text"><strong>${i.title}</strong><small>${i.place||i.group}</small></span>
      <span class="stock-count">${amount(i)}${low(i)&&html`<small>Купить</small>`}</span></button>`)}</div>
      ${!shown.length&&html`<p class="hint">Нет позиций по этому фильтру.</p>`}`:
      html`<p class="hint panel">Добавьте инструмент или расходник. Задайте минимальный остаток, чтобы вовремя пополнить запас.</p>`}
    <a class="secondary full spaced" href="#projects/backup">Резервная копия</a>`;
}
