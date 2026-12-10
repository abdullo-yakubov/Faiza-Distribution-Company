import {t} from '../i18n/index.js';

export const MASK = '••••••••';

// Чувствительное значение (паспорт, ИНН, оклад) показывается только после явного «Показать», иначе — маска.
export function maskSensitive(value, revealed, present = true) {
  if (!present) return '—';
  if (!revealed) return MASK;
  return value === null || value === undefined || value === '' ? '—' : String(value);
}

// Телефон приводится к виду +992XXXXXXXXX; пустое значение остаётся пустым, неверное возвращается как есть для показа ошибки сервера.
export function normalizePhone(value) {
  const raw = String(value ?? '').replace(/[\s\-()]/g, '');
  return raw;
}
export const phoneValid = value => !value || /^\+992\d{9}$/.test(normalizePhone(value));

// Контакты нового сотрудника: оба номера обязательны и различаются. Возвращает ошибки по полям; окончательно проверяет сервер.
export function newContactErrors(phone, phone2) {
  const errors = {};
  if (!normalizePhone(phone)) errors.phone = t('Укажите основной телефон сотрудника.');
  else if (!phoneValid(phone)) errors.phone = t('Телефон указывается в формате +992XXXXXXXXX.');
  if (!normalizePhone(phone2)) errors.phone2 = t('Укажите дополнительный телефон сотрудника.');
  else if (!phoneValid(phone2)) errors.phone2 = t('Телефон указывается в формате +992XXXXXXXXX.');
  else if (normalizePhone(phone2) === normalizePhone(phone)) errors.phone2 = t('Основной и дополнительный телефоны должны различаться.');
  return errors;
}

export const contractTypes = () => [['permanent', t('Бессрочный')], ['fixed_term', t('Срочный')], ['part_time', t('Неполная занятость')], ['contractor', t('Подряд')]];
export const employmentStatuses = () => [['active', t('Работает')], ['on_leave', t('В отпуске')], ['dismissed', t('Уволен')]];
export const leaveKinds = () => [['vacation', t('Ежегодный отпуск')], ['sick', t('Больничный')], ['unpaid', t('Без содержания')]];
export const historyKinds = () => ({position: t('Должность'), department: t('Подразделение'), branch: t('Филиал'), status: t('Статус')});

export const labelOf = (pairs, code) => pairs.find(([key]) => key === code)?.[1] || code || '—';
