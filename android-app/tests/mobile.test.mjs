import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';

async function openWorkshop(t) {
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml'};
  const root=new URL('../www/',import.meta.url);
  const server=createServer((req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    try { const bytes=readFileSync(new URL(path,root));
      res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'}).end(bytes);
    } catch {res.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const executablePath=process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);
  const browser=await chromium.launch({executablePath});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:360,height:800},colorScheme:'light',serviceWorkers:'block'});
  const external=[],errors=[];
  await context.route('**/*',route=>{
    if(new URL(route.request().url()).origin===origin) return route.continue();
    external.push(route.request().url());return route.abort();
  });
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6500);
  await page.goto(origin);
  return {page,origin,external,errors};
}

test('Простое создание заказа без категории, работы в мастерской и редактирование',async t=>{
  const {page,origin,errors}=await openWorkshop(t);
  await page.goto(origin+'/#projects/new');
  await page.getByRole('heading',{name:'Новый заказ'}).waitFor();
  await page.getByLabel('Название или краткое описание').fill('Работа в мастерской');
  await page.getByLabel('Где выполняется работа').selectOption('workshop');
  await page.getByRole('button',{name:'Создать заказ'}).click();
  await page.getByRole('heading',{name:'Работа в мастерской'}).waitFor();
  await page.getByText('В мастерской',{exact:false}).first().waitFor();
  const url=page.url();
  await page.reload();
  await page.getByRole('link',{name:'Изменить',exact:true}).click();
  await page.getByText('Клиент и детали заказа').click();
  await page.getByLabel('Категория для поиска и статистики').selectOption('Подоконник');
  await page.getByRole('button',{name:'Сохранить заказ'}).click();
  await page.waitForURL(url);
  await page.getByRole('link',{name:'Изменить',exact:true}).click();
  await page.getByText('Клиент и детали заказа').click();
  assert.equal(await page.getByLabel('Категория для поиска и статистики').inputValue(),'Подоконник');
  assert.deepEqual(errors,[]);
});

test('Рабочий маршрут, отмена ошибки, два дня, абразивы, финансы, темы и старый расчёт',async t=>{
  const {page,origin,external,errors}=await openWorkshop(t);
  await page.getByRole('heading',{name:'В работе'}).waitFor();
  assert.deepEqual(external,[]);
  const saved={id:'legacy-7',updatedAt:10,draft:{client:{name:'Сохранённый заказ'}},totals:{area:2}};
  await page.evaluate(s=>localStorage.setItem('rc.orders.v1',s),JSON.stringify([saved]));
  const nav=page.getByRole('navigation',{name:'Разделы мастерской'});
  assert.equal(await nav.getByRole('link').count(),5);
  await page.getByRole('link',{name:/Первый заказ/}).click();
  await page.getByLabel('Название или краткое описание').fill('Дубовая столешница');
  await page.getByText('Привязать готовый расчёт').click();
  await page.getByLabel('Расчёт из калькулятора').selectOption('legacy-7');
  await page.getByRole('button',{name:'Создать заказ'}).click();
  await page.getByRole('heading',{name:'Дубовая столешница'}).waitFor();
  const projectUrl=page.url();
  await page.clock.install({time:new Date('2026-10-15T09:00:00Z')});
  await page.getByRole('button',{name:'Начать работу'}).click();
  await page.getByRole('heading',{name:'Работа началась'}).waitFor();
  await page.clock.fastForward(10*60000);
  await page.getByRole('button',{name:'Демонтаж',exact:true}).first().click();
  await page.getByRole('heading',{name:'Демонтаж'}).waitFor();
  await page.getByRole('button',{name:/Отменить последнее действие/}).click();
  await page.getByRole('heading',{name:'Работа началась'}).waitFor();
  await page.getByRole('button',{name:'Шлифовка',exact:true}).first().click();
  await page.clock.fastForward(20*60000);
  await page.getByRole('button',{name:'Пауза',exact:true}).click();
  await page.getByRole('button',{name:'Продолжить этап'}).waitFor();
  await page.reload();
  await page.getByRole('button',{name:'Продолжить этап'}).click();
  await page.clock.fastForward(10*60000);
  await page.getByRole('button',{name:'Завершить работу на сегодня'}).click();
  await page.getByRole('button',{name:'Начать следующий рабочий день'}).waitFor();
  await page.clock.setSystemTime(new Date('2026-10-16T09:00:00Z'));
  await page.getByRole('button',{name:'Начать следующий рабочий день'}).click();
  await page.getByText('Все этапы · выбрать любой').click();
  await page.locator('details').getByRole('button',{name:'Покрытие',exact:true}).click();
  await page.clock.fastForward(20*60000);
  await page.getByRole('button',{name:'Начать сушку'}).click();
  await page.getByText('Идёт сушка',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Уборка',exact:true}).first().click();
  await page.clock.fastForward(30*60000);
  await page.getByRole('button',{name:'Завершить работу на сегодня'}).click();
  await page.getByRole('link',{name:'Расход лака, масла и абразивных дисков'}).click();
  await page.getByRole('button',{name:'+ Абразивный диск'}).click();
  const line=page.locator('.material-row').last();
  await line.locator('input').nth(0).fill('3M Xtract P120');
  await line.locator('input').nth(1).fill('12');
  await line.locator('input').nth(2).fill('65');
  await page.getByRole('button',{name:'Сохранить расход'}).click();
  await page.getByRole('link',{name:'Завершить заказ'}).click();
  await page.getByLabel('Получено от клиента всего, ₽').fill('25000');
  await page.getByLabel('Способ оплаты').selectOption('cash');
  await page.getByLabel('Кто заказчик').selectOption('business');
  await page.getByLabel('Прочие расходы, ₽').fill('500');
  await page.getByRole('button',{name:'Завершить заказ'}).click();
  await page.getByText('Итог заказа',{exact:true}).waitFor();
  assert.equal(await page.locator('.visit').count(),2);
  await page.getByText('Наличные',{exact:true}).waitFor();
  await page.getByText('Расчётный НПД (6%)').waitFor();
  await page.locator('.visit summary').first().click();
  await page.getByRole('link',{name:'Исправить время'}).first().click();
  await page.getByLabel('Часы',{exact:true}).fill('1');
  await page.getByLabel('Минуты',{exact:true}).fill('0');
  await page.getByRole('button',{name:'Сохранить время'}).click();
  await page.getByRole('heading',{name:'Дубовая столешница'}).waitFor();
  await page.getByRole('link',{name:'Изменить',exact:true}).click();
  await page.getByLabel('Название или краткое описание').fill('Кухня');
  await page.getByRole('button',{name:'Сохранить заказ'}).click();
  await page.getByRole('heading',{name:'Кухня'}).waitFor();
  assert.equal(page.url(),projectUrl);
  await page.getByRole('link',{name:'Открыть связанный расчёт'}).click();
  await page.waitForURL('**/calculator.html#order/legacy-7');
  await page.getByRole('link',{name:'Моя мастерская'}).click();
  await nav.getByText('Мастерская').click();
  await page.getByText('Склад',{exact:true}).waitFor();
  await nav.getByText('Прогресс').click();
  await page.getByText('Кухня',{exact:true}).waitFor();
  await page.getByText(/23\s*720 ₽/).waitFor();
  await page.getByText(/22\s*220 ₽/).waitFor();
  await page.getByLabel('Выбрать тему').click();
  await page.getByLabel('Тёмная',{exact:true}).check();
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('rc.orders.v1'))),[saved]);
  await nav.getByText('Заказы').click();
  await page.getByLabel('Поиск заказов').fill('не найдено');
  await page.getByText('По запросу ничего не найдено.').waitFor();
  await page.getByLabel('Поиск заказов').fill('кух');
  await page.getByText('Кухня',{exact:true}).waitFor();
  await page.getByRole('link',{name:'Резервная копия'}).click();
  await page.getByText('Сохранить в файл').waitFor();
  const preserved=await page.evaluate(async()=>{
    const {listProjects,importMissing}=await import('/work/store.js');
    const {exportText}=await import('/work/backup.js');
    const [p]=await listProjects();
    const copy=exportText([p]);
    const result=await importMissing(copy);
    return {result,materials:p.materials?.length,workdays:p.visits.length};
  });
  assert.deepEqual(preserved,{result:{added:0,skipped:1},materials:1,workdays:2});
  assert.deepEqual(errors,[]);
});

test('Быстрый калькулятор внутри общего интерфейса и создание заказа',async t=>{
  const {page,errors}=await openWorkshop(t);
  await page.getByRole('navigation').getByText('Калькулятор').click();
  await page.getByRole('heading',{name:'Калькулятор'}).waitFor();
  await page.getByLabel('Длина, мм').fill('1200');
  await page.getByLabel('Ширина, мм').fill('600');
  await page.getByText('0,72 м²').waitFor();
  await page.getByRole('button',{name:'Показать текст для клиента'}).click();
  await page.locator('textarea.quote-text').waitFor();
  await page.getByRole('button',{name:'Создать заказ по расчёту'}).click();
  await page.getByRole('heading',{name:'Реставрация поверхности'}).waitFor();
  const info=await page.evaluate(async()=>{
    const {listProjects}=await import('/work/store.js');
    const {projectStats}=await import('/work/model.js');
    const [p]=await listProjects();
    return {area:p.legacy.area,materials:p.legacy.materials.length,cost:projectStats(p).expenses};
  });
  assert.equal(info.area,0.72);
  assert.ok(info.materials>0);
  assert.ok(info.cost>0);
  assert.deepEqual(errors,[]);
});

test('Material recipes, area from order, manual mix and persistence',async t=>{
  const {page,origin,errors}=await openWorkshop(t);
  await page.goto(origin+'/#shop/recipes');
  await page.getByRole('button',{name:'Добавить материал'}).click();
  await page.getByLabel('Название материала').fill('Лак тестовый');
  await page.getByLabel('Расход на м², один слой').fill('100');
  await page.getByLabel('Цена упаковки, ₽').fill('5000');
  await page.getByLabel('Фасовка',{exact:true}).fill('0,5');
  await page.getByLabel('Единица фасовки').selectOption('l');
  await page.getByLabel('Частей 1').fill('3');
  await page.getByLabel('Плотность 1, г/мл (необязательно)').fill('1,2');
  await page.getByLabel('Плотность 2, г/мл (необязательно)').fill('0,8');
  await page.getByRole('button',{name:'Сохранить материал'}).click();
  await page.reload();
  await page.getByRole('button',{name:/Лак тестовый/}).waitFor();
  await page.getByRole('link',{name:'Калькулятор замеса'}).click();
  assert.equal(await page.getByLabel('Источник площади').inputValue(),'area');
  await page.getByLabel('Площадь, м²').fill('0,5');
  await page.getByText('Стоимость замеса: 520 ₽').waitFor();
  await page.getByLabel('Источник площади').selectOption('manual');
  await page.getByLabel('Длина, мм').fill('2000');
  await page.getByLabel('Ширина, мм').fill('1000');
  await page.getByText('Всего: 220 г / 200 мл').waitFor();
  await page.getByRole('button',{name:'Добавить изделие'}).click();
  await page.getByLabel('Длина, мм').nth(1).fill('1000');
  await page.getByLabel('Ширина, мм').nth(1).fill('1000');
  await page.getByText('Всего: 330 г / 300 мл').waitFor();
  await page.goto(origin+'/#calculator');
  await page.getByLabel('Длина, мм').fill('2000');
  await page.getByLabel('Ширина, мм').fill('1000');
  await page.getByRole('button',{name:'Создать заказ по расчёту'}).click();
  await page.getByRole('link',{name:'Рассчитать замес материалов'}).click();
  await page.getByText('Всего: 220 г / 200 мл').waitFor();
  await page.getByText('Изделие 1 · 2 м²').waitFor();
  await page.getByRole('link',{name:'Справочник материалов'}).click();
  await page.getByRole('button',{name:'Добавить материал'}).click();
  await page.getByLabel('Название материала').fill('Шпаклёвка');
  await page.getByLabel('Способ расчёта').selectOption('manual');
  await page.getByLabel('Пропорции по').selectOption('g');
  await page.getByLabel('Число компонентов').selectOption('3');
  await page.getByLabel('Частей 1').fill('10');
  await page.getByLabel('Частей 2').fill('2');
  await page.getByRole('button',{name:'Сохранить материал'}).click();
  await page.getByRole('link',{name:'Калькулятор замеса'}).click();
  await page.getByLabel('Материал',{exact:true}).selectOption({label:'Шпаклёвка'});
  await page.getByLabel('Что известно').selectOption('0');
  await page.getByLabel('Количество',{exact:true}).fill('100');
  await page.getByText('Всего: 130 г / — мл').waitFor();
  assert.deepEqual(errors,[]);
});

test('Whole component rounding selector, exact ratio and persistence',async t=>{
 const {page,origin,errors}=await openWorkshop(t);
 await page.evaluate(()=>localStorage.setItem('workshop.recipes.v1',JSON.stringify([{id:'oil',name:'Oil',mode:'area',basis:'ml',rateUnit:'ml',rate:50,parts:[{name:'Oil',ratio:3},{name:'Hardener',ratio:1}]}])));
 await page.goto(origin+'/#calculator/mix');
 await page.getByLabel('Источник площади').selectOption('area');
 await page.getByLabel('Площадь, м²').fill('1');
 await page.getByText('Всего: — г / 52 мл').waitFor();
 await page.getByText('— г / 39 мл',{exact:true}).waitFor();
 await page.getByText('— г / 13 мл',{exact:true}).waitFor();
 await page.getByLabel('Округление компонентов').selectOption('none');
 await page.getByText('Всего: — г / 50 мл').waitFor();
 await page.getByText('— г / 37,5 мл',{exact:true}).waitFor();
 await page.reload();
 assert.equal(await page.getByLabel('Округление компонентов').inputValue(),'none');
 assert.deepEqual(errors,[]);
});


test('Забежная ступень: посимвольные замеры, сохранение без blur, повторное открытие',async t=>{
  const {page,origin,errors}=await openWorkshop(t);
  await page.goto(origin+'/calculator.html#calc');
  await page.locator('.item').first().getByRole('radio',{name:'Своя форма'}).click();
  const dialog=page.getByRole('dialog',{name:'Своя форма'});
  await dialog.getByRole('button',{name:'Забежная ступень',exact:true}).click();
  const values=['415','985','110','945'];
  for(let i=0;i<values.length;i++){
    const input=dialog.getByTestId('poly-side-'+i);
    assert.equal(await input.inputValue(),'');
    await input.pressSequentially(values[i]);
    for(let j=0;j<=i;j++)assert.equal(await dialog.getByTestId('poly-side-'+j).inputValue(),values[j]);
  }
  await dialog.getByRole('button',{name:'Готово',exact:true}).click();
  await page.locator('.item').first().getByRole('button',{name:'Изменить форму'}).click();
  for(let i=0;i<4;i++)assert.equal(await dialog.getByTestId('poly-side-'+i).inputValue(),values[i]);
  await dialog.getByTestId('poly-side-3').fill('946');
  assert.equal(await dialog.getByTestId('poly-side-0').inputValue(),'415');
  await dialog.getByRole('button',{name:'Готово',exact:true}).click();
  await page.locator('.item').first().getByRole('button',{name:'Изменить форму'}).click();
  assert.equal(await dialog.getByTestId('poly-side-3').inputValue(),'946');
  assert.deepEqual(errors,[]);
});


test('Столешница со смещением: шесть размеров, расчёт и повторное открытие',async t=>{
  const {page,origin,errors}=await openWorkshop(t);
  await page.goto(origin+'/calculator.html#calc');
  await page.locator('.item').first().getByRole('radio',{name:'Своя форма'}).click();
  const dialog=page.getByRole('dialog',{name:'Своя форма'});
  await dialog.getByRole('button',{name:'Г-образная со смещением',exact:true}).click();
  assert.equal(await dialog.getByRole('button',{name:'Готово',exact:true}).isDisabled(),true);
  const values=['41','98','23','180','64','13'];
  for(let i=0;i<6;i++)await dialog.getByTestId('offset-dim-'+i).fill(values[i]);
  assert.equal(await dialog.getByRole('button',{name:'Готово',exact:true}).isDisabled(),false);
  await dialog.getByRole('button',{name:'Готово',exact:true}).click();
  await page.locator('.item').first().getByRole('button',{name:'Изменить форму'}).click();
  for(let i=0;i<6;i++)assert.equal(await dialog.getByTestId('offset-dim-'+i).inputValue(),values[i]);
  assert.deepEqual(errors,[]);
});

test('Strict orthogonal editor: restore skewed contour and draw on grid',async t=>{
  const {page,origin,errors}=await openWorkshop(t);
  await page.goto(origin+'/calculator.html#calc');
  await page.evaluate(async()=>{
    const {defaultDraft,defaultSettings}=await import('/js/defaults.js');
    const {saveDraft}=await import('/js/store.js');
    const d=defaultDraft(defaultSettings());
    d.surfaces[0].shape='poly';
    d.surfaces[0].pts=[[0,980],[70,0],[710,-90],[1040,-480],[2840,-540],[2810,100],[780,245],[410,990]].map(([x,y],i)=>({x,y,m:[980,640,510,1800,640,2030,850,410][i]}));
    saveDraft(d);
  });
  await page.reload();
  await page.locator('.item').first().getByRole('button',{name:'Изменить форму'}).click();
  const dialog=page.getByRole('dialog',{name:'Своя форма'});
  await dialog.getByRole('button',{name:'90° · прямые углы'}).click();
  const stats=dialog.locator('.pe__stats');
  assert.match(await stats.innerText(),/1,58/);
  assert.match(await stats.innerText(),/7,86/);
  const sides=dialog.locator('line.pe__side');
  assert.equal(await sides.count(),8);
  assert.ok(await sides.evaluateAll(ls=>ls.every(l=>l.getAttribute('x1')===l.getAttribute('x2')||l.getAttribute('y1')===l.getAttribute('y2'))));
  assert.equal(await dialog.locator('.pe__dim-badge').count(),8);
  await dialog.getByRole('button',{name:'Готово',exact:true}).click();
  await page.locator('.item').first().getByRole('button',{name:'Изменить форму'}).click();
  assert.equal(await dialog.getByRole('button',{name:'90° · прямые углы'}).getAttribute('aria-pressed'),'true');
  await dialog.getByRole('button',{name:'С нуля',exact:true}).click();
  const svg=dialog.locator('svg.pe__svg');
  await svg.scrollIntoViewIfNeeded();
  const box=await svg.boundingBox();
  for(const [x,y] of [[.20,.22],[.78,.26],[.73,.75],[.23,.70]]){
    await page.mouse.click(box.x+x*box.width,box.y+y*box.height);
  }
  await dialog.getByRole('button',{name:'Замкнуть',exact:true}).click();
  assert.equal(await sides.count(),4);
  assert.ok(await sides.evaluateAll(ls=>ls.every(l=>l.getAttribute('x1')===l.getAttribute('x2')||l.getAttribute('y1')===l.getAttribute('y2'))));
  assert.equal(await dialog.getByRole('button',{name:'Готово',exact:true}).isDisabled(),false);
  assert.deepEqual(errors,[]);
});

test('Разбивка в сохранённом заказе, скидка и скачивание PNG с чертежами', async (t) => {
  const { page, origin, errors } = await openWorkshop(t);
  const saved = {
    id: 'quote-2', updatedAt: 10, draft: {
      client: { name: 'Пробный заказ' },
      surfaces: [
        { id: 'a', shape: 'rect', l: 1800, w: 900, name: 'Столешница' },
        { id: 'b', shape: 'poly', name: 'Подоконник', pts: [
          { x: 0, y: 0, m: 1600 }, { x: 1600, y: 0 }, { x: 1600, y: 400 },
          { x: 900, y: 400 }, { x: 900, y: 600 }, { x: 0, y: 600, e: true },
        ] },
      ],
    },
  };
  await page.evaluate((s) => localStorage.setItem('rc.orders.v1', JSON.stringify([s])), saved);
  await page.goto(origin + '/calculator.html#order/quote-2/quote');
  const quote = page.getByRole('region', { name: 'Цены по изделиям' });
  await quote.getByRole('rowheader', { name: 'Столешница' }).waitFor();
  await quote.getByRole('rowheader', { name: 'Подоконник' }).waitFor();
  assert.equal(await page.locator('.tpl__text').first().getByText(/Подоконник/).count(), 0);
  await quote.getByRole('checkbox', { name: 'Добавить разбивку в текст для клиента' }).check();
  assert.match(await page.locator('.tpl__text').first().textContent(), /Столешница.*масло-воск[^\n]*лак[\s\S]*Подоконник/);
  await page.getByLabel('Скидка на заказ').fill('10');
  await quote.getByRole('rowheader', { name: 'Итого со скидкой' }).waitFor();
  await quote.getByRole('checkbox', { name: 'Итого без скидки' }).check();
  await quote.getByRole('checkbox', { name: 'К оплате физлицом' }).check();
  await quote.getByRole('checkbox', { name: 'К оплате организацией / ИП' }).check();
  await quote.getByRole('rowheader', { name: /К оплате организацией/ }).waitFor();
  assert.equal(await quote.locator('tfoot tr').count(), 5);
  const before = await quote.locator('tfoot').textContent();
  await page.reload();
  await quote.getByRole('rowheader', { name: 'Итого со скидкой' }).waitFor();
  assert.equal(await quote.locator('tfoot').textContent(), before);
  assert.equal(await page.getByLabel('Скидка на заказ').inputValue(), '10');
  await page.getByRole('button', { name: 'Картинка с чертежами' }).click();
  await page.getByLabel('Имя мастера').fill('Иван Примеров');
  await page.getByLabel('Телефон мастера').fill('+70000000000');
  await page.getByRole('button', { name: 'Сохранить подпись' }).click();
  await page.getByRole('button', { name: 'Картинка с чертежами' }).click();
  const preview = await quote.locator('img').evaluate(async (img) => {
    await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight };
  });
  assert.ok(preview.width >= 800 && preview.height >= 1300 && preview.height < 1550);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Скачать PNG' }).click();
  const png = await download;
  assert.equal(png.suggestedFilename(), 'Расчёт стоимости.png');
  assert.equal(readFileSync(await png.path()).subarray(1, 4).toString(), 'PNG');
  await page.getByLabel('Единица скидки').selectOption('rub');
  await page.getByLabel('Скидка на заказ').fill('500');
  assert.equal(await quote.locator('img').count(), 0);
  assert.equal(await quote.locator('.quote__off td').first().textContent(), '−500\u00a0₽');
  assert.deepEqual(errors, []);
});

test('Авторство остаётся по краям длинного контура и на увеличенном фрагменте PNG', async (t) => {
  const { page } = await openWorkshop(t);
  const changes = await page.evaluate(async () => {
    const { renderQuotePng } = await import('/js/quote-image.js');
    const quote = {
      rows: [
        { item: { shape: 'rect', l: 3570, w: 610 }, qty: 1, area: 2.18, name: 'Столешница', price: { oil: 30000, lacquer: 36000 } },
        { item: { shape: 'poly', pts: [[0, 0], [1700, 0], [1700, 600], [1040, 600], [1040, 590], [1030, 590],
          [1030, 580], [1020, 580], [1020, 600], [0, 600]].map(([x, y]) => ({ x, y })) },
          qty: 1, area: 1.02, name: 'Стол с вырезом', price: { oil: 14000, lacquer: 17000 } },
      ],
      price: { oil: { final: 44000 }, lacquer: { final: 53000 } },
    };
    async function pixels(author) {
      const image = await createImageBitmap(await renderQuotePng(quote, '₽', author));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      image.close();
      return ctx;
    }
    const a = await pixels({ name: 'Иван Примеров', phone: '+70000000000' });
    const b = await pixels({ name: 'Александр Михайлов', phone: '+71111111111' });
    const crops = [
      [176, 222, 115, 64], [610, 222, 115, 64], // Оба конца столешницы без центральной части.
      [320, 952, 220, 100], // Увеличенный фрагмент выреза, отдельно от общего вида.
    ];
    return crops.map((crop) => {
      const first = a.getImageData(...crop).data;
      const second = b.getImageData(...crop).data;
      let changed = 0;
      for (let i = 0; i < first.length; i += 4) {
        if (Math.abs(first[i] - second[i]) > 6) changed += 1;
      }
      return changed;
    });
  });
  assert.ok(changes.every((count) => count > 100), `Изменённые пиксели подписи: ${changes}`);
});

test('Склад, контроль остатка и повторное восстановление рецептов и склада',async t=>{
  const {page,origin,errors}=await openWorkshop(t);
  await page.goto(origin+'/#shop');
  await page.getByText('Добавить позицию',{exact:false}).click();
  await page.getByLabel('Название',{exact:true}).fill('Масло');
  await page.getByLabel('Остаток',{exact:true}).fill('0,75');
  await page.getByLabel('Единица').selectOption({label:'л'});
  await page.getByLabel(/Купить при/).fill('0,2');
  await page.getByText('Сохранить позицию').click();
  await page.getByLabel(/Количество/).fill('0,6');
  await page.getByRole('button',{name:'Списать'}).click();
  await page.getByText('0,15 л',{exact:true}).waitFor();
  await page.getByLabel(/Количество/).fill('1');
  await page.getByRole('button',{name:'Списать'}).click();
  await page.getByText(/Недостаточно остатка/).waitFor();
  await page.reload();
  await page.getByText('0,15 л',{exact:false}).waitFor();
  const result=await page.evaluate(async()=>{
    const {exportText}=await import('/work/backup.js');
    const {loadStock,saveStock}=await import('/work/stock.js');
    const {loadRecipes}=await import('/work/mix.js');
    const {importMissing}=await import('/work/store.js');
    const recipe={id:crypto.randomUUID(),name:'Лак',mode:'area',basis:'ml',rateUnit:'ml',rate:'50',parts:[{name:'А',ratio:'1'}]};
    const raw=exportText([],[recipe],loadStock());
    saveStock([]);
    const a=await importMissing(raw),b=await importMissing(raw);
    return [a.added,b.skipped,loadStock()[0].amount,loadRecipes()[0].name];
  });
  assert.deepEqual(result,[2,2,0.15,'Лак']);
  assert.deepEqual(errors,[]);
});

test('Две стороны, целое количество, перенос в замес и в подробный расчёт',async t=>{
  const {page,origin,errors}=await openWorkshop(t);
  await page.evaluate(()=>{
    localStorage.setItem('workshop.recipes.v1',JSON.stringify([{id:crypto.randomUUID(),name:'Лак',mode:'area',basis:'ml',rateUnit:'ml',rate:'50',parts:[{name:'А',ratio:'1'}]}]));
    localStorage.setItem('workshop.theme.v1','dark');
  });
  await page.goto(origin+'/#calculator');
  await page.getByLabel('Длина, мм').fill('1800');
  await page.getByLabel('Ширина, мм').fill('900');
  await page.getByLabel('Обе стороны').check();
  await page.getByLabel('Количество, шт.').fill('1.5');
  assert.ok(await page.getByText('Создать заказ по расчёту').isDisabled());
  await page.getByLabel('Количество, шт.').fill('2');
  await page.getByText('Замес по площади').click();
  await page.getByText('Всего: — г / 324 мл').waitFor();
  await page.goBack();
  await page.getByText(/Перенести в подробный/).click();
  await page.locator('.total__area').filter({hasText:/6,48/}).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.getByRole('link',{name:'Моя мастерская'}).click();
  await page.getByText(/6,48 м²/).waitFor();
  assert.deepEqual(errors,[]);
});
