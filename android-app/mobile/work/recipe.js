export const number = v => Number(String(v ?? '').trim().replace(',','.'));
export const positive = v => Number.isFinite(number(v)) && number(v)>0;
export function validateRecipe(r) {
  return !!(r.name?.trim() && ['g','ml'].includes(r.basis) && ['g','ml'].includes(r.rateUnit) &&
    ['area','manual'].includes(r.mode) && (r.mode==='manual'||positive(r.rate)) &&
    Array.isArray(r.parts)&&r.parts.length>=1&&r.parts.length<=3&&r.parts.every(p=>p.name?.trim()&&positive(p.ratio)&&(!String(p.density??'').trim()||positive(p.density))) &&
    (r.mode==='manual'||r.rateUnit===r.basis||r.parts.every(p=>positive(p.density))));
}
