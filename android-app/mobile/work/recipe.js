export const number = v => Number(String(v ?? '').trim().replace(',','.'));
export const positive = v => Number.isFinite(number(v)) && number(v)>0;
export function packageError(r) {
  if (![r.packPrice,r.packSize].some(v=>String(v??'').trim())) return '';
  if (!positive(r.packPrice)||!positive(r.packSize)||!['ml','l','g','kg'].includes(r.packUnit))
    return 'Укажите цену и размер упаковки больше нуля или оставьте оба поля пустыми.';
  return '';
}
export function validateRecipe(r) {
  return !!(!packageError(r) && r.name?.trim() && ['g','ml'].includes(r.basis) && ['g','ml'].includes(r.rateUnit) &&
    ['area','manual'].includes(r.mode) && (r.mode==='manual'||positive(r.rate)) &&
    Array.isArray(r.parts)&&r.parts.length>=1&&r.parts.length<=3&&r.parts.every(p=>p.name?.trim()&&positive(p.ratio)&&(!String(p.density??'').trim()||positive(p.density))) &&
    (r.mode==='manual'||r.rateUnit===r.basis||r.parts.every(p=>positive(p.density))));
}
