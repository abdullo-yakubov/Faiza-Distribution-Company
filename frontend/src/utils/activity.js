// Уровень насыщенности ячейки карты активности: завершённые операции важнее времени в приложении.
export function activityIntensity(day) {
  if (day.completed > 0) return Math.min(4, 1 + Math.floor(Math.log2(day.completed)));
  return day.activeSeconds > 0 ? 1 : 0;
}

// Ширина одной недельной колонки карты (13px ячейка + 4px отступ) — подписи месяцев считаются от неё.
export const ACTIVITY_COLUMN_PX = 17;
