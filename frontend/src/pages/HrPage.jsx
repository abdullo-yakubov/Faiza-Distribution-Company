import React, {useEffect, useState} from 'react';
import {Pager, Empty} from '../components/ui';
import {api} from '../services/api.js';
import {t} from '../i18n/index.js';
import {HrCard} from '../components/HrCard.jsx';
import {employmentStatuses, labelOf} from '../utils/hr.js';

const PAGE_SIZE = 15;

// Раздел «Кадры»: список сотрудников с поиском и фильтрами и кадровая карточка. Что видно и что можно менять, решает сервер.
export function HrPage() {
  const [filters, setFilters] = useState({q: '', branch: '', status: ''}), [query, setQuery] = useState('');
  const [page, setPage] = useState(1), [data, setData] = useState(null), [branches, setBranches] = useState([]);
  const [error, setError] = useState(''), [selected, setSelected] = useState(null), [revision, setRevision] = useState(0);

  useEffect(() => { api('/branches').then(rows => setBranches(Array.isArray(rows) ? rows : [])).catch(() => setBranches([])); }, []);
  useEffect(() => {
    const timer = setTimeout(() => { setFilters(f => f.q === query ? f : {...f, q: query}); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({page, pageSize: PAGE_SIZE});
    if (filters.q) params.set('q', filters.q);
    if (filters.branch) params.set('branch', filters.branch);
    if (filters.status) params.set('status', filters.status);
    setError('');
    api('/hr/employees?' + params, {signal: controller.signal}).then(setData).catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => controller.abort();
  }, [filters, page, revision]);

  if (selected) return <HrCard userId={selected} branches={branches} onBack={() => setSelected(null)} onChanged={() => setRevision(v => v + 1)}/>;
  const items = data?.items || [];
  return <section className="panel">
    <div className="panel-heading"><div><h2>{t('Кадры: сотрудники')}</h2><p>{t('Паспорт, ИНН и оклад скрыты и показываются только по кнопке «Показать» с записью в журнал аудита.')}</p></div></div>
    <div className="table-filters" role="search">
      <label className="search"><span className="sr-only">{t('Поиск по имени, табельному номеру или должности')}</span>
        <input type="search" value={query} maxLength={160} placeholder={t('Поиск по имени, табельному номеру или должности')} onChange={e => setQuery(e.target.value)}/></label>
      <select aria-label={t('Филиал')} value={filters.branch} onChange={e => { setFilters({...filters, branch: e.target.value}); setPage(1); }}>
        <option value="">{t('Все филиалы')}</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <select aria-label={t('Статус')} value={filters.status} onChange={e => { setFilters({...filters, status: e.target.value}); setPage(1); }}>
        <option value="">{t('Все статусы')}</option>{employmentStatuses().map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="table-scroll"><table>
      <thead><tr><th>{t('Сотрудник')}</th><th>{t('Табельный номер')}</th><th>{t('Должность')}</th><th>{t('Филиал')}</th><th>{t('Статус')}</th></tr></thead>
      <tbody>{items.map(row => <tr key={row.userId}>
        <td><button type="button" className="document-btn" onClick={() => setSelected(row.userId)} aria-label={t('Открыть карточку') + ': ' + row.fullName}>{row.fullName || t('Имя не указано')}</button>{row.contactsMissing && <small className="field-error">{t('Не заполнены контактные телефоны.')}</small>}</td>
        <td>{row.employeeCode || '—'}</td>
        <td>{row.position || '—'}{row.department ? <small>{row.department}</small> : null}</td>
        <td>{row.branchName || '—'}</td>
        <td>{labelOf(employmentStatuses(), row.employmentStatus)}</td>
      </tr>)}</tbody>
    </table>{data && !items.length && <Empty text={t('Сотрудники не найдены.')}/>}</div>
    <Pager index={data?.page || 1} total={data?.total || 0} pageSize={PAGE_SIZE} onChange={setPage}/>
  </section>;
}
