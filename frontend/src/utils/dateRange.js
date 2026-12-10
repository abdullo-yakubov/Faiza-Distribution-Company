// Чистые функции выбора периода (даты — строки YYYY-MM-DD, как и во всём интерфейсе).
const MS = 86400000;
export const isIso = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '');
const parse = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const format = date => date.toISOString().slice(0, 10);

export const addDays = (iso, days) => format(new Date(parse(iso).getTime() + days * MS));
export const addMonths = (iso, months) => {
  const date = parse(iso), day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return format(target);
};
// День недели с понедельником = 0.
export const weekdayIndex = iso => (parse(iso).getUTCDay() + 6) % 7;
export const isWeekend = iso => weekdayIndex(iso) >= 5;
export const monthKey = iso => iso.slice(0, 7);
export const clampDate = (iso, min, max) => (min && iso < min ? min : max && iso > max ? max : iso);

// Сетка месяца: 6 недель по 7 дней, неделя начинается с понедельника.
export function monthGrid(iso) {
  const first = iso.slice(0, 8) + '01';
  const start = addDays(first, -weekdayIndex(first));
  return Array.from({length: 6}, (_, week) => Array.from({length: 7}, (_, day) => addDays(start, week * 7 + day)));
}

export function presetRange(kind, end) {
  if (kind === 'today') return {from: end, to: end};
  if (kind === 'week') return {from: addDays(end, -6), to: end};
  if (kind === 'month') return {from: end.slice(0, 8) + '01', to: end};
  if (kind === 'quarter') { const m = Number(end.slice(5, 7)); const q = Math.floor((m - 1) / 3) * 3 + 1; return {from: end.slice(0, 5) + String(q).padStart(2, '0') + '-01', to: end}; }
  return null;
}

// Выбор диапазона двумя щелчками. Возвращает новое состояние и готовый диапазон (после второго щелчка).
export function pickDate(anchor, iso, min, max) {
  const day = clampDate(iso, min, max);
  if (!anchor) return {anchor: day, range: null};
  return {anchor: null, range: day < anchor ? {from: day, to: anchor} : {from: anchor, to: day}};
}
export const inRange = (iso, from, to) => !!from && !!to && iso >= from && iso <= to;
// Шаг клавиатурной навигации по сетке.
export function moveFocus(iso, key) {
  switch (key) {
    case 'ArrowLeft': return addDays(iso, -1);
    case 'ArrowRight': return addDays(iso, 1);
    case 'ArrowUp': return addDays(iso, -7);
    case 'ArrowDown': return addDays(iso, 7);
    case 'PageUp': return addMonths(iso, -1);
    case 'PageDown': return addMonths(iso, 1);
    case 'Home': return addDays(iso, -weekdayIndex(iso));
    case 'End': return addDays(iso, 6 - weekdayIndex(iso));
    default: return null;
  }
}
