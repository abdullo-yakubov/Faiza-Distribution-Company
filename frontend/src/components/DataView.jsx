import React, {useEffect, useMemo, useState} from 'react';
import {Search, RefreshCw, ServerCrash, ShieldAlert, ChevronLeft, ChevronRight} from './icons.jsx';
import {Empty} from './ui.jsx';
import {records} from '../utils/format.js';
import {t} from '../i18n/index.js';

// Загрузка одного ресурса с отменой устаревшего запроса. Ответ привязан к ключу: прежние данные не
// показываются под новыми фильтрами, а повтор после ошибки — тот же запрос.
export function useResource(key, loader) {
  const [state, setState] = useState({key: null, status: 'loading', data: null, error: null});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({key, status: 'loading', data: null, error: null});
    loader(controller.signal)
      .then(data => { if (!controller.signal.aborted) setState({key, status: 'success', data, error: null}); })
      .catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') setState({key, status: 'error', data: null, error}); });
    return () => controller.abort();
    // loader меняется на каждом рендере; запрос определяется ключом.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const current = state.key === key ? state : {key, status: 'loading', data: null, error: null};
  return [current, () => setAttempt(n => n + 1)];
}

export function Skeleton({rows = 4}) {
  return <div className="fz-skeleton" role="status" aria-label={t('Загрузка')}>{Array.from({length: rows}, (_, i) => <i key={i}/>)}</div>;
}

// Ошибка загрузки с понятной причиной и повтором. 404 — сервер ещё не опубликовал раздел.
export function LoadError({error, onRetry}) {
  const status = error?.status;
  const Icon = status === 403 ? ShieldAlert : ServerCrash;
  const title = status === 403 ? t('Недостаточно прав') : status === 404 ? t('Раздел пока не подключён на сервере') : status === 0 ? t('Сервер недоступен') : t('Не удалось загрузить данные');
  const text = status === 404 ? t('Интерфейс готов, но сервер не отвечает на этот адрес. Обратитесь к администратору системы.') : error?.message;
  return <div className="fz-state fz-state-error" role="alert"><Icon size={26} aria-hidden="true"/><h3>{title}</h3><p>{text}</p>
    {status !== 403 && <button type="button" className="button secondary" onClick={onRetry}><RefreshCw size={16} aria-hidden="true"/>{t('Повторить загрузку')}</button>}</div>;
}

export function Tabs({tabs, value, onChange, label}) {
  return <div className="fz-tabs" role="tablist" aria-label={label}>
    {tabs.map(([id, text, count]) => <button key={id} type="button" role="tab" aria-selected={value === id} className={value === id ? 'active' : ''} onClick={() => onChange(id)}>
      {text}{count != null && <span className="fz-tab-count">{count}</span>}</button>)}
  </div>;
}

// Таблица справочника или журнала: поиск по видимым полям, сортировка сервером, пустое и ошибочное состояния.
// columns: [{key, label, render?, numeric?, search?}]; rows приходят из useResource.
// V11 (F-020): страницы серверного списка. Кнопки с подписью для экранного диктора, номер страницы объявляется вежливо.
export function Pager({page, pageSize, total, onPage}) {
  if (total == null) return null;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <nav className="pagination fz-pager" aria-label={t('Страницы списка')}>
    <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t('Предыдущая страница')} title={t('Предыдущая страница')}><ChevronLeft size={18} aria-hidden="true"/></button>
    <span aria-live="polite">{t('Страница')} {Math.min(page, pages)} {t('из')} {pages}</span>
    <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t('Следующая страница')} title={t('Следующая страница')}><ChevronRight size={18} aria-hidden="true"/></button>
  </nav>;
}

// Выбор порядка сортировки серверного списка: options — [[value, label]].
export function SortSelect({value, onChange, options}) {
  return <label className="fz-inline-select"><span>{t('Порядок')}</span>
    <select aria-label={t('Порядок')} value={value} onChange={event => onChange(event.target.value)}>{options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>;
}

export function DataView({state, onRetry, columns, title, hint, empty, searchPlaceholder, toolbar, rowKey = row => row.id, onRow, serverSearch: serverSearchProp = false, query: queryProp, onQueryChange: onQueryProp, paged, sortOptions}) {
  // paged — результат usePagedList: поиск и сортировка выполняются сервером, внизу — страницы и общее число записей.
  const serverSearch = serverSearchProp || Boolean(paged);
  const controlledQuery = paged ? paged.query : queryProp;
  const onQueryChange = paged ? paged.setQuery : onQueryProp;
  const [query, setQuery] = useState('');
  const rows = Array.isArray(state.data) ? state.data : [];
  const search = serverSearch ? (controlledQuery || '') : query;
  const visible = useMemo(() => {
    if (serverSearch) return rows;
    const q = query.trim().toLocaleLowerCase();
    if (!q) return rows;
    return rows.filter(row => columns.some(c => String(c.search ? c.search(row) : row[c.key] ?? '').toLocaleLowerCase().includes(q)));
  }, [rows, query, columns, serverSearch]);
  return <section className="panel fz-data">
    <div className="panel-heading fz-data-head">
      <div>{title && <h2>{title}</h2>}{hint && <p>{hint}</p>}</div>
      <div className="fz-data-tools">
        {toolbar}
        {paged && sortOptions && <SortSelect value={paged.sort} onChange={paged.setSort} options={sortOptions}/>}
        <label className="fz-search-field"><Search size={16} aria-hidden="true"/><span className="sr-only">{t('Поиск')}</span>
          <input type="search" value={search} onChange={e => serverSearch ? onQueryChange?.(e.target.value) : setQuery(e.target.value)} placeholder={searchPlaceholder || t('Поиск по таблице')}/></label>
      </div>
    </div>
    {state.status === 'loading' ? <Skeleton/> : state.status === 'error' ? <LoadError error={state.error} onRetry={onRetry}/> :
      !visible.length ? <><Empty text={search ? t('По запросу ничего не найдено. Измените условия поиска.') : (empty ?? t('Нет записей.'))}/>
        {paged && paged.page > 1 && <div className="table-footer"><span>{records(paged.total ?? 0)}</span><Pager page={paged.page} pageSize={paged.pageSize} total={Math.max(paged.total ?? 0, (paged.page - 1) * paged.pageSize + 1)} onPage={paged.setPage}/></div>}</> :
      <>
        {paged && paged.total != null && <div className="table-footer fz-table-footer-top"><span>{records(paged.total)}</span><Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage}/></div>}
        <div className="table-scroll" tabIndex={0} role="region" aria-label={title || t('Таблица')}><table className="fz-table">{title && <caption className="sr-only">{title}</caption>}
          <thead><tr>{columns.map(c => <th key={c.key} scope="col" className={c.numeric ? 'numeric' : undefined}>{c.label}</th>)}</tr></thead>
          <tbody>{visible.map(row => <tr key={rowKey(row)} className={onRow ? 'fz-row-link' : undefined} onClick={onRow ? () => onRow(row) : undefined}>
            {columns.map(c => <td key={c.key} data-label={c.label} className={c.numeric ? 'numeric' : undefined}>{c.render ? c.render(row) : row[c.key] ?? '—'}</td>)}</tr>)}</tbody>
        </table></div>
        <div className="table-footer">{paged && paged.total != null
          ? <><span>{records(paged.total)}</span><Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage}/></>
          : <span>{records(visible.length)}{visible.length !== rows.length ? ' ' + t('из') + ' ' + rows.length : ''}</span>}</div>
      </>}
  </section>;
}

export function Badge({tone = 'neutral', children}) {
  return <span className={'fz-badge fz-badge-' + tone}>{children}</span>;
}

// Количество: строки сервера (decimal как строка) без потери точности; лишние нули дробной части убираются.
export function quantity(value) {
  const raw = String(value ?? '0');
  const [whole, fraction = ''] = raw.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (trimmed ? ',' + trimmed : '');
}
