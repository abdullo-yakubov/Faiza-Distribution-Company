// Уровень насыщенности ячейки карты активности: завершённые операции важнее времени в приложении.
export function activityIntensity(day) {
  if (day.completed > 0) return Math.min(4, 1 + Math.floor(Math.log2(day.completed)));
  return day.activeSeconds > 0 ? 1 : 0;
}

// Ширина одной недельной колонки карты (13px ячейка + 4px отступ) — подписи месяцев считаются от неё.
export const ACTIVITY_COLUMN_PX = 17;

const isActive = day => day.activeSeconds > 0 || day.actions > 0;

// Пустые ячейки перед 1 января, чтобы недели начинались с понедельника.
export const leadingBlanks = isoDay => (new Date(isoDay + 'T00:00:00Z').getUTCDay() + 6) % 7;

// Номер недельной колонки, в которой начинается каждый месяц года (для подписей над картой).
export function monthColumns(days) {
  if (!days.length) return [];
  const blanks = leadingBlanks(days[0].day);
  const columns = [];
  days.forEach((day, index) => { if (day.day.endsWith('-01')) columns.push({month: Number(day.day.slice(5, 7)) - 1, column: Math.floor((blanks + index) / 7)}); });
  return columns;
}

// Длительность для людей: «1 ч 05 мин», «45 мин», «0 мин». Единицы (уже переведённые) передаёт вызывающий код.
export function formatDuration(seconds, units) {
  const total = Math.round((seconds || 0) / 60);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) return `${rest} ${units.minutes}`;
  return `${hours} ${units.hours} ${String(rest).padStart(2, '0')} ${units.minutes}`;
}

// Сводка по дням года: серии активных дней, лучший день, среднее время и распределение по дням недели.
// today — ISO-дата Душанбе; дни после неё не учитываются, текущая серия может начинаться вчера.
export function activityInsights(days, today) {
  const past = days.filter(day => !today || day.day <= today);
  let longest = 0; let run = 0;
  for (const day of past) { run = isActive(day) ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0;
  let index = past.length - 1;
  if (index >= 0 && !isActive(past[index]) && past[index].day === today) index -= 1;
  for (; index >= 0 && isActive(past[index]); index -= 1) current += 1;
  const active = past.filter(isActive);
  const best = active.reduce((top, day) => !top || day.completed > top.completed || (day.completed === top.completed && day.actions > top.actions) ? day : top, null);
  const weekdays = Array.from({length: 7}, () => ({actions: 0, completed: 0, activeSeconds: 0}));
  for (const day of past) {
    const slot = weekdays[(new Date(day.day + 'T00:00:00Z').getUTCDay() + 6) % 7];
    slot.actions += day.actions; slot.completed += day.completed; slot.activeSeconds += day.activeSeconds;
  }
  const activeSeconds = active.reduce((sum, day) => sum + day.activeSeconds, 0);
  return {
    currentStreak: current, longestStreak: longest, bestDay: best,
    averageSeconds: active.length ? Math.round(activeSeconds / active.length) : 0,
    weekdays
  };
}
