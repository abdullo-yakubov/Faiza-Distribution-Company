import React from 'react';
import {Badge} from '../../components/DataView.jsx';
import {t} from '../../i18n/index.js';

export const rowsOf = state => Array.isArray(state.data) ? state.data : [];
export const actionButton = (label, run) => <button type="button" className="button secondary" onClick={run}>{label}</button>;

export const active = row => row.active === false ? <Badge tone="muted">{t('Отключён')}</Badge> : <Badge tone="ok">{t('Активен')}</Badge>;
export const stockDocKinds = {receipt: t('Приёмка'), transfer: t('Перемещение'), writeoff: t('Списание'), count: t('Инвентаризация'), state_change: t('Смена состояния')};
export const docStatus = {
  draft: [t('Черновик'), 'muted'], posted: [t('Проведён'), 'ok'], in_transit: [t('В пути'), 'info'], received: [t('Получен'), 'ok'],
  cancelled: [t('Отменён'), 'muted'], reversed: [t('Сторнирован'), 'warn'], ordered: [t('Заказан'), 'info'], partial: [t('Частично получен'), 'warn'], closed: [t('Закрыт'), 'muted'],
  // V11 (F-018): состояния заказа клиента и рейса — те же коды, что в DocumentStates (Application).
  confirmed: [t('Подтверждён'), 'info'], reserved: [t('Зарезервирован'), 'info'], picking: [t('Комплектуется'), 'info'],
  partially_shipped: [t('Частично отгружен'), 'warn'], shipped: [t('Отгружен'), 'ok'], delivered: [t('Доставлен'), 'ok'],
  planned: [t('Запланирован'), 'muted'], loading: [t('Загрузка'), 'info'], in_progress: [t('В рейсе'), 'info'], completed: [t('Завершён'), 'ok'],
  active: [t('Активен'), 'ok'], suspended: [t('Приостановлен'), 'warn']
};
export const status = value => { const [label, tone] = docStatus[value] || [value, 'neutral']; return <Badge tone={tone}>{label}</Badge>; };
export const statusOptions = codes => codes.map(code => [code, docStatus[code][0]]);
// Отгрузка: «posted» — товар списан со склада и находится у водителя или ждёт рейса.
export const shipmentStatus = {posted: [t('В доставке'), 'info'], delivered: [t('Доставлено'), 'ok'], returned: [t('Возвращено'), 'warn']};
export const shipmentBadge = value => { const [label, tone] = shipmentStatus[value] || [value, 'neutral']; return <Badge tone={tone}>{label}</Badge>; };
export const units = {pcs: t('шт.'), kg: t('кг'), l: t('л'), m: t('м'), pack: t('уп.')};
export const unit = code => units[code] || code || '—';
export const stockStates = {available: t('Доступен'), quarantine: t('Карантин'), blocked: t('Заблокирован')};
export const expiryBadge = {expired: [t('Просрочена'), 'danger'], expiring: [t('Срок истекает'), 'warn'], ok: [t('В сроке'), 'ok'], none: [t('Без срока'), 'muted']};

// Фильтр серверного списка: пустое значение — «все».
export function FilterSelect({label, value, onChange, options, all = t('Все')}) {
  return <label className="fz-inline-select"><span>{label}</span>
    <select aria-label={typeof label==='string'?label:undefined} value={value} onChange={event => onChange(event.target.value)}>
      <option value="">{all}</option>
      {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select></label>;
}
export const rowActions = children => <div className="fz-row-actions">{children}</div>;

// Фильтры по умолчанию свёрнуты; на кнопке видно, сколько из них включено.
export function Filters({count, children}) {
  return <details>
    <summary className="button secondary">{t('Фильтры')}{count > 0 && <span className="fz-tab-count">{count}</span>}</summary>
    <div style={{display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-2)', marginTop: 'var(--sp-2)'}}>{children}</div>
  </details>;
}
export const activeFilters = (...values) => values.filter(Boolean).length;
// Пустое состояние со следующим шагом: пояснение и кнопка действия.
export const emptyStep = (text, label, run) => <>{text} {actionButton(label, run)}</>;
