import { html, useState } from '../js/vendor/preact-htm.js';
import { duration, money, openVisit, projectStatus, projectStats, visitStats } from '../work/model.js';
import { artFor, Facts, Filters, ProjectRow, SectionTitle } from './components.js';
import { localDate, pathFor } from './forms.js';
import { useClock } from './visits.js';
import { Icon } from './icons.js';

export function Today({projects}) {
  const live = projects.find(openVisit);
  const now = useClock(!!live);
  const day = localDate(now);
  const todo = projects.filter(p=>p.doneAt === null && p !== live);
  const scheduled = todo.filter(p=>p.scheduled && p.scheduled >= day).sort((a,b)=>a.scheduled.localeCompare(b.scheduled));
  const overdue = todo.filter(p=>p.scheduled && p.scheduled < day).sort((a,b)=>a.scheduled.localeCompare(b.scheduled));
  const featured = live || scheduled.find(p=>p.scheduled===day) || overdue[0] || scheduled[0] || todo[0];
  const agenda=[...overdue,...scheduled].filter(p=>p!==featured);
  const dateLabel=p=>p.scheduled===day?'Сегодня':(p.scheduled<day?'Просрочено · ':'')+
    new Date(p.scheduled+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
  const stage = live && visitStats(openVisit(live),now);
  const done = projects.filter(p=>p.doneAt !== null);
  return html`<p class="dateline">${new Date(now).toLocaleDateString('ru-RU',{weekday:'long',month:'long',day:'numeric'})}</p><h1>В работе</h1>
    <a class="hero" href=${featured ? pathFor(featured) : '#projects/new'}><div class="hero-image"><img src=${artFor(featured?.type)} alt=""/>
    ${featured && html`<span class="hero-tag"><i></i>${projectStatus(featured)}</span>`}</div>
    <div class="hero-body"><small>${featured?.scheduled&&!live?dateLabel(featured):featured?.type || 'Моя мастерская'}</small><h2>${featured?.title || (projects.length ? 'Новый заказ' : 'Первый заказ')}</h2>
    <div class="hero-footer"><span>${stage ? (stage.running || (stage.paused ? 'Пауза' : 'Между этапами'))+' · '+duration(stage.active,true) :
      featured ? 'Открыть заказ' : 'Создать заказ'}</span><span class="round-arrow"><${Icon} name="arrow"/></span></div></div></a>
    <div class="tool-links"><a href="calculator.html#calc">Подробный расчёт</a><a href="#calculator/mix">Замес</a></div>
    ${featured&&html`<a class="primary" href="#projects/new">Новый заказ</a>`}
    ${agenda.length>0&&html`<${SectionTitle} title="Ближайшие работы" href="#projects" link="Заказы"/>
      <div class="rows">${agenda.slice(0,3).map(p=>html`<${ProjectRow} key=${p.id} project=${p} subtitle=${dateLabel(p)+' · '+(p.address || p.type)}/>`)}</div>`}
    <${SectionTitle} title="Моя работа" href="#progress" link="Итоги"/>
    <div class="panel"><${Facts} rows=${[['Открытые заказы',projects.length-done.length],['Завершённые',done.length]]}/></div>`;
}
export function Projects({projects}) {
  const [filter,setFilter]=useState('all');
  const [search,setSearch]=useState('');
  const normalize=s=>s.toLowerCase().replaceAll('ё','е').replace(/[^a-zа-я0-9]/g,'');
  const terms=search.trim().split(/\s+/).map(normalize);
  const shown=projects.filter(p=>(filter==='all'||(filter==='done')===(p.doneAt!==null)) &&
    terms.every(t=>normalize([p.title,p.client,p.address,p.type,p.note].join(' ')).includes(t)));
  return html`<h1>Заказы</h1><a class="primary" href="#projects/new">Новый заказ</a>
    ${projects.length>0&&html`<input type="search" class="lookup" aria-label="Поиск заказов" placeholder="Заказ, клиент, телефон или адрес" value=${search} onInput=${e=>setSearch(e.target.value)}/>`}
    <div class="spaced"><${Filters} options=${[['all','Все'],['open','Открытые'],['done','Завершённые']]} value=${filter} onChange=${setFilter}/></div>
    <div class="rows">${shown.map(p=>html`<${ProjectRow} key=${p.id} project=${p}/>`)}</div>
    ${!shown.length && html`<p class="hint">${search?'По запросу ничего не найдено.':projects.length ? 'В этом списке пока пусто.' : 'Здесь появятся ваши заказы и рабочие дни.'}</p>`}
    <${SectionTitle} title="Расчёты и данные"/><div class="rows"><a class="row" href="calculator.html#orders"><span class="tile"><${Icon} name="calc"/></span><strong>Сохранённые расчёты</strong></a>
    <a class="row" href="#projects/backup"><span class="tile"><${Icon} name="shop"/></span><strong>Резервная копия</strong></a></div>`;
}
export function Progress({projects}) {
  const done = projects.filter(p=>p.doneAt !== null);
  const paid = projects.filter(p=>p.received !== null);
  const known = paid.map(p=>projectStats(p)).filter(stats=>stats.net!==null);
  const received = paid.reduce((sum,p)=>sum+p.received,0);
  const net = known.reduce((sum,p)=>sum+p.net,0);
  const closedVisits = projects.flatMap(p=>p.visits.filter(v=>v.endedAt!==null));
  const active = closedVisits.reduce((sum,v)=>sum+visitStats(v).active,0);
  return html`<p class="dateline">За всё время</p><h1>Прогресс</h1><div class="finance"><small>Получено по заказам</small><strong>${paid.length ? money(received) : 'Нет данных'}</strong>
    <div>Заказы с оплатой <b>${paid.length} / ${projects.length}</b></div>
    <div>Завершённые заказы <b>${done.length}</b></div></div>
    <${SectionTitle} title="Результаты"/><div class="panel"><${Facts} rows=${[['Работа за закрытые дни',closedVisits.length ? duration(active) : 'Нет записей'],
      ['После прямых расходов',known.length ? (known.some(p=>p.costEstimate) ? '≈ ' : '')+money(net) : 'Недостаточно данных'],
      ['После расходов и НПД',known.length?'≈ '+money(known.reduce((n,s)=>n+s.afterTax,0)):'Недостаточно данных'],
      ['Учтено в остатке',known.length+' / '+projects.length]]}/></div>
    ${done.length > 0 && html`<${SectionTitle} title="Достижения"/><div class="row award"><span class="tile"><${Icon} name="medal"/></span><div class="row-text"><strong>Первая реставрация</strong><small>Есть завершённый заказ</small></div></div>
    <${SectionTitle} title="Завершённые заказы"/><div class="rows">${done.map(p=>html`<${ProjectRow} key=${p.id} project=${p} subtitle=${'Получено · '+money(p.received)}/>`)}</div>`}`;
}
