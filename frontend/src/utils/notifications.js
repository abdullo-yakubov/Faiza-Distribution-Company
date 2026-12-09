// Чистая логика уведомлений: тихие часы, прочитанное, новые срочные и настройки звука. Без обращений к window.
export const severityOrder = ['urgent', 'warning', 'info'];

export function parseClock(value, fallback) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
  if (!m) return fallback;
  const h = Number(m[1]), min = Number(m[2]);
  return h > 23 || min > 59 ? fallback : h * 60 + min;
}

// Интервал может переходить через полночь (22:00-07:00); равные границы означают, что тихих часов нет.
export function inQuietHours(from, to, now) {
  const a = parseClock(from, null), b = parseClock(to, null);
  if (a === null || b === null || a === b) return false;
  const n = now instanceof Date ? now.getHours() * 60 + now.getMinutes() : now;
  return a < b ? n >= a && n < b : n >= a || n < b;
}

export const defaultSettings = {sound: true, quiet: false, from: '22:00', to: '07:00'};
export function normalizeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    sound: s.sound !== false, quiet: s.quiet === true,
    from: parseClock(s.from, null) === null ? defaultSettings.from : s.from, to: parseClock(s.to, null) === null ? defaultSettings.to : s.to,
  };
}

export const readKey = userId => `faiza-notifications-read:${userId}`;
export const settingsKey = userId => `faiza-notifications-settings:${userId}`;

export function loadJson(storage, key, fallback) {
  try { const raw = storage?.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
export function saveJson(storage, key, value) {
  try { storage?.setItem(key, JSON.stringify(value)); } catch { /* хранилище недоступно */ }
}

export const unreadItems = (items, read) => items.filter(x => !read.includes(x.id));

// Прочитанное хранится только для существующих уведомлений, чтобы список в localStorage не рос бесконечно.
export const pruneRead = (read, items) => read.filter(id => items.some(x => x.id === id));

export function groupBySeverity(items) {
  return severityOrder.map(severity => ({severity, items: items.filter(x => x.severity === severity)})).filter(g => g.items.length);
}

// Новые срочные: id, которых не было в прошлом ответе. Первый ответ после загрузки страницы ничего не считает новым.
export function newUrgent(previousIds, items, read = []) {
  if (!previousIds) return [];
  return items.filter(x => x.severity === 'urgent' && !previousIds.has(x.id) && !read.includes(x.id));
}

export const shouldPlaySound = (settings, now = new Date()) => settings.sound && !(settings.quiet && inQuietHours(settings.from, settings.to, now));
