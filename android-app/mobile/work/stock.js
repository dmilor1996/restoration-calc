import { check } from './model.js';

const key='workshop.stock.v1';
export const groups=['Расходники','Инструмент'];
export const units=['шт','мл','г','л','кг','м','м²'];
export function validateStock(items) {
  check(Array.isArray(items) && items.every(i=>i && typeof i.id==='string' && /^[a-f0-9-]{36}$/i.test(i.id) &&
    typeof i.title==='string' && i.title.trim() && typeof i.place==='string' && groups.includes(i.group) &&
    units.includes(i.unit) && [i.amount,i.minimum].every(n=>Number.isFinite(n)&&n>=0&&(i.unit!=='шт'||Number.isSafeInteger(n))) &&
    Array.isArray(i.log) && i.log.every(e=>Number.isFinite(e.delta)&&Number.isSafeInteger(e.at))) &&
    new Set(items.map(i=>i.id)).size===items.length,'Проверьте складские позиции, единицы и остатки.');
  return items;
}
export function loadStock(){
  return validateStock(JSON.parse(localStorage.getItem(key)||'[]'));
}
export function saveStock(items){
  localStorage.setItem(key,JSON.stringify(validateStock(items)));
}
export function adjust(item,delta,at=Date.now()){
  const amount=Math.round((item.amount+delta)*1000)/1000;
  check(amount>=0,'Недостаточно остатка для списания.');
  check(Number.isFinite(delta)&&amount!==item.amount,'Введите количество с точностью до тысячных.');
  const next={...item,amount,log:[{at,delta:Math.round(delta*1000)/1000},...item.log]};
  return validateStock([next])[0];
}
