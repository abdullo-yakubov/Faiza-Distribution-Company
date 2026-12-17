// Shared building blocks of the V1.0.1 modules. Imported only by lazy pages.
import React, {useId, useRef, useState} from 'react';
import {LazyMotion, MotionConfig} from 'motion/react';
import * as m from 'motion/react-m';
import * as RTabs from '@radix-ui/react-tabs';
import * as RTooltip from '@radix-ui/react-tooltip';
import {Dialog} from './Dialog.jsx';
import {PageState} from './PageState.jsx';
import {StatusBadge} from './StatusBadge.jsx';
import {Empty} from './ui.jsx';
import {ChevronDown, Info} from './icons.jsx';
import {usePageData} from '../hooks/usePageData.js';
import {api} from '../services/api.js';
import {t} from '../i18n/index.js';
import '../styles/modules.css';

const features = () => import('./motionFeatures.js').then(r => r.default);

export function Module({children}) {
  return <MotionConfig reducedMotion="user">
    <LazyMotion features={features} strict>
      <RTooltip.Provider delayDuration={250}><div className="fz-module">{children}</div></RTooltip.Provider>
    </LazyMotion>
  </MotionConfig>;
}

// Loads one endpoint (or several, keyed by name) and renders loading and error states.
export function useResource(source) {
  const [revision, setRevision] = useState(0);
  const key = typeof source === 'string' ? source : JSON.stringify(source);
  const state = usePageData(key + '#' + revision, async signal => {
    if (typeof source === 'string') return api(source, {signal});
    const entries = await Promise.all(Object.entries(source).map(async ([name, path]) => [name, await api(path, {signal})]));
    return Object.fromEntries(entries);
  });
  // A reload after saving keeps the current screen (open tab, filters) until the new data arrives.
  const last = useRef(null);
  if (state.status === 'success') last.current = {key, data: state.data};
  const shown = state.status === 'loading' && last.current?.key === key ? {status: 'success', data: last.current.data, error: null} : state;
  return [shown, () => setRevision(v => v + 1)];
}

export function Resource({source, children}) {
  const [state, reload] = useResource(source);
  return <PageState state={state} onRetry={reload} onLogin={() => window.location.reload()}>
    {state.status === 'success' && children(state.data, reload)}
  </PageState>;
}

export function KpiGrid({children, label}) {
  return <section className="fz-kpis fz-role-kpis" aria-label={label}>{children}</section>;
}

export function KpiCard({label, value, hint, tone, onClick, actionLabel}) {
  return <article className={'fz-kpi' + (tone ? ' fz-kpi-' + tone : '')}>
    <header><span>{label}</span></header>
    <strong>{value}</strong>
    {hint && <small>{hint}</small>}
    {onClick && <button type="button" className="text-btn" onClick={onClick}>{actionLabel || t('Открыть')}</button>}
  </article>;
}

export function Panel({title, note, actions, children}) {
  const id = useId();
  return <section className="panel fz-panel" aria-labelledby={id}>
    <div className="panel-heading">
      <div><h2 id={id}>{title}</h2>{note && <p>{note}</p>}</div>
      {actions && <div className="heading-actions">{actions}</div>}
    </div>
    {children}
  </section>;
}

// columns: [{key, title, render?, numeric?}]. On narrow screens every row becomes a card.
export function DataTable({columns, rows, rowKey = row => row.id, empty, caption}) {
  if (!rows.length) return <Empty text={empty || t('Записей пока нет.')}/>;
  return <div className="table-scroll fz-table" tabIndex={0} role="region" aria-label={caption}>
    <table>
      <caption className="tw:sr-only">{caption}</caption>
      <thead><tr>{columns.map(c => <th key={c.key} scope="col" className={c.numeric ? 'fz-num' : undefined}>{c.title}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={rowKey(row, index)}>
        {columns.map(c => <td key={c.key} data-label={c.title} className={c.numeric ? 'fz-num' : undefined}>{c.render ? c.render(row) : row[c.key] ?? '—'}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

const extraStatuses = {
  pending: ['pending_approval'],
  achieved: ['paid', t('Достигнута')],
  scheduled: ['draft', t('Запланировано')],
  expired: ['inactive', t('Истекло')],
  revoked: ['cancelled', t('Отозвано')],
  active: ['active', t('Действует')],
  confirmed: ['approved', t('Подтверждён')],
  reserved: ['open', t('Зарезервирован')],
  partially_shipped: ['partially_paid', t('Частично отгружен')],
  shipped: ['in_transit', t('Отгружен')],
  ordered: ['open', t('Заказан')],
  partial: ['partially_paid', t('Частично получен')],
  planned: ['draft', t('Запланирован')],
  loading: ['pending_approval', t('Загрузка машины')],
  in_progress: ['in_transit', t('В пути')],
  completed: ['posted', t('Завершён')],
};

export function Status({status}) {
  const [base, label] = extraStatuses[status] || [status];
  return <StatusBadge status={base} label={label}/>;
}

export function Tabs({tabs, label, initial}) {
  const [value, setValue] = useState(initial || tabs[0][0]);
  const id = useId();
  const current = tabs.some(tab => tab[0] === value) ? value : tabs[0][0];
  return <RTabs.Root value={current} onValueChange={setValue}>
    <RTabs.List className="fz-tabs" aria-label={label}>
      {tabs.map(([key, title]) => <RTabs.Trigger key={key} value={key} className="fz-tab">
        {title}
        {key === current && <m.span layoutId={id} className="fz-tab-indicator" transition={{duration: .2}}/>}
      </RTabs.Trigger>)}
    </RTabs.List>
    {tabs.map(([key, , content]) => <RTabs.Content key={key} value={key} className="fz-tab-panel">{content}</RTabs.Content>)}
  </RTabs.Root>;
}

export function Hint({text}) {
  return <RTooltip.Root>
    <RTooltip.Trigger asChild><button type="button" className="icon-btn fz-hint" aria-label={text}><Info size={16}/></button></RTooltip.Trigger>
    <RTooltip.Portal><RTooltip.Content className="fz-tooltip" sideOffset={6}>{text}<RTooltip.Arrow className="fz-tooltip-arrow"/></RTooltip.Content></RTooltip.Portal>
  </RTooltip.Root>;
}

export function ExpandableCard({title, summary, badge, children, defaultOpen = false}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return <article className="panel fz-expandable">
    <button type="button" className="fz-expandable-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>
      <span><strong>{title}</strong>{summary && <small>{summary}</small>}</span>
      {badge}
      <ChevronDown size={18} aria-hidden="true" className="fz-chevron"/>
    </button>
    {open && <m.div id={id} className="tw:grid tw:gap-2.5 tw:px-4 tw:pt-1 tw:pb-4" initial={{opacity: 0, y: -6}} animate={{opacity: 1, y: 0}} transition={{duration: .18}}>{children}</m.div>}
  </article>;
}

// A dialog with a form: keeps the dialog open and shows the server message when the request fails.
export function FormDialog({title, submitLabel, danger, onSubmit, onClose, children}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit();
      onClose();
    } catch (e) {
      setError(t(e.message));
      setBusy(false);
    }
  }
  return <Dialog title={title} busy={busy} onClose={onClose} footer={<>
    <button type="button" className="button secondary" disabled={busy} onClick={onClose}>{t('Отмена')}</button>
    <button type="submit" form={id} className={'button ' + (danger ? 'danger' : 'primary')} disabled={busy}>{busy ? t('Сохранение…') : submitLabel || t('Сохранить')}</button>
  </>}>
    <form id={id} onSubmit={submit} className="tw:grid tw:gap-3">
      {children}
      {error && <div className="error" role="alert">{error}</div>}
    </form>
  </Dialog>;
}

export function Guard({allow, children, fallback = null}) {
  return allow ? children : fallback;
}
