// Readable names for permission codes "module.action". The registry itself lives on the server.
import {t} from '../i18n/index.js';

export const moduleNames = {
  executive: t('Центр руководителя'), finance: t('Финансы'), treasury: t('Казначейство'), accounting: t('Бухгалтерия'), cash: t('Касса'),
  approvals: t('Согласования'), organization: t('Организационная структура'), access: t('Пользователи и доступ'), strategy: t('Цели и показатели'),
  branches: t('Филиалы'), procurement: t('Снабжение'), delivery: t('Доставка'), processes: t('Бизнес-процессы'), sales: t('Продажи'),
  warehouse: t('Склад'), logistics: t('Логистика'), marketing: t('Маркетинг'), hr: t('Кадры'), audit: t('Аудит'), system: t('Система'),
};

export const actionNames = {
  read: t('Просмотр'), create: t('Создание'), update_draft: t('Изменение черновика'), delete_draft: t('Удаление черновика'), approve: t('Согласование'),
  reject: t('Отклонение'), post: t('Проведение'), execute: t('Исполнение'), reverse: t('Сторнирование'), export: t('Экспорт'), assign: t('Назначение'),
  configure: t('Настройка'), audit: t('Проверка журнала'), receive: t('Приёмка'), delegate: t('Делегирование'),
};

export function permissionName(code) {
  const [module, action] = String(code).split('.');
  return `${moduleNames[module] || module}: ${actionNames[action] || action}`;
}
