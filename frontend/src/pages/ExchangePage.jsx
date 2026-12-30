import React, {useRef, useState} from 'react';
import {AlertTriangle, CheckCircle, CircleX, Download, Settings, ShieldAlert} from '../components/icons.jsx';
import {DataTable} from '../components/kit.jsx';
import {PageState} from '../components/PageState.jsx';
import {Select, boxOptions} from '../components/PageParts.jsx';
import {StatusBadge} from '../components/StatusBadge.jsx';
import {Pager} from '../components/ui.jsx';
import {usePageData} from '../hooks/usePageData.js';
import {api, download} from '../services/api.js';
import {dateText, dateTimeText, money, today} from '../utils/format.js';
import {t} from '../i18n/index.js';
import '../styles/features/exchange.css';

const PAGE_SIZE = 15;

// Состояние обмена различается словом, значком и цветом.
const states = {
  ok: {word: t('Работает'), tone: 'success', Icon: CheckCircle, hint: t('1С получает документы и отвечает на них.')},
  errors: {word: t('Есть ошибки'), tone: 'warning', Icon: AlertTriangle, hint: t('1С отклонила часть документов. Откройте причину в списке, исправьте данные в 1С и повторите загрузку там.')},
  offline: {word: t('Нет связи'), tone: 'danger', Icon: CircleX, hint: t('1С давно не обращалась или не смогла войти. Проверьте, что 1С запущена, есть интернет и включён обмен по расписанию.')},
  not_configured: {word: t('Не настроен'), tone: 'neutral', Icon: Settings, hint: t('1С ещё не подключена. Главный администратор создаёт подключение: раздел «Безопасность», блок «Интеграционные клиенты».')},
};
export const stateInfo = state => states[state] || states.not_configured;

// Отказ во входе актуален, пока после него не было успешного обмена.
export function authAlarm(summary) {
  const failure = summary?.authFailure;
  if (!failure) return null;
  return !summary.lastExchangeAt || Date.parse(failure.at) > Date.parse(summary.lastExchangeAt) ? failure : null;
}

export function exchangeQuery({system = '', day = '', cashboxId = '', status = ''}, page) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({system, day, cashboxId, status})) if (value) params.set(key, value);
  if (page) { params.set('page', page); params.set('pageSize', PAGE_SIZE); }
  return params.toString();
}

export const rejectedFirst = items => [...items].sort((a, b) => Number(b.status === 'rejected') - Number(a.status === 'rejected'));

export function documentOutcome(item) {
  if (item.status === 'rejected') return {badge: 'rejected', label: t('Отклонён'), note: item.error || t('1С не сообщила причину.')};
  if (item.status === 'accepted') return {badge: 'posted', label: t('Принят'), note: item.externalNumber ? t('Номер в 1С:') + ' ' + item.externalNumber : ''};
  return {badge: 'pending_approval', label: t('Ждёт 1С'), note: t('1С ещё не подтвердила приём.')};
}

export function documentKind(item) {
  if (String(item.eventType || '').endsWith('reversed')) return t('Сторно');
  return item.type === 'income' ? t('Приход') : t('Расход');
}

export function emptyText(filters) {
  if (filters.day || filters.cashboxId || filters.system) return t('По выбранным условиям документов нет. Измените день или кассу либо сбросьте отбор.');
  if (filters.status === 'rejected') return t('Отклонённых документов нет.');
  if (filters.status === 'waiting') return t('Все документы получили ответ от 1С.');
  if (filters.status === 'accepted') return t('1С пока не приняла ни одного документа.');
  return t('Документов для обмена пока нет. Проведите кассовый документ, и он появится здесь.');
}

export function StateBanner({summary}) {
  const {word, tone, Icon, hint} = stateInfo(summary.state);
  return <div className={'ex-state ex-' + tone}>
    <Icon size={32} aria-hidden="true"/>
    <div>
      <strong>{word}</strong>
      <p>{hint}</p>
    </div>
    <dl>
      <dt>{t('Последний обмен')}</dt>
      <dd>{summary.lastExchangeAt ? dateTimeText(summary.lastExchangeAt) : t('ещё не было')}</dd>
    </dl>
  </div>;
}

export function AuthAlarm({failure}) {
  return <div className="ex-alarm" role="alert">
    <ShieldAlert size={24} aria-hidden="true"/>
    <div>
      <strong>{t('1С не смогла войти: секрет отозван или не подходит')}</strong>
      <p>{failure.clientName} · {dateTimeText(failure.at)}</p>
      <p>{t('Попросите главного администратора выпустить новый секрет в разделе «Безопасность», блок «Интеграционные клиенты», и введите его в настройках 1С. Документы не потеряются: они дождутся связи.')}</p>
    </div>
  </div>;
}

const counters = [['waiting', t('Ждут ответа')], ['accepted', t('Приняты')], ['rejected', t('Отклонены')]];

export function Counters({summary, status, onSelect}) {
  return <div className="ex-counters" role="group" aria-label={t('Отбор по ответу 1С')}>
    {counters.map(([key, label]) => <button key={key} type="button" className={'ex-counter ex-counter-' + key + (summary[key] > 0 ? ' has-items' : '')} aria-pressed={status === key} onClick={() => onSelect(status === key ? '' : key)}>
      <span>{label}</span>
      <strong>{summary[key]}</strong>
    </button>)}
  </div>;
}

export function DocumentsTable({items, currency, empty}) {
  const columns = [
    {key: 'status', title: t('Ответ 1С'), render: item => { const outcome = documentOutcome(item); return <span className="ex-outcome"><StatusBadge status={outcome.badge} label={outcome.label}/>{outcome.note && <small>{outcome.note}</small>}</span>; }},
    {key: 'document', title: t('Документ'), render: item => <span>{item.documentNumber || '—'}<small className="fz-sub">{documentKind(item)} · {dateText(item.date)}</small></span>},
    {key: 'cashbox', title: t('Касса'), render: item => item.cashboxName},
    {key: 'counterparty', title: t('Контрагент'), render: item => item.counterpartyName || '—'},
    {key: 'amount', title: t('Сумма'), numeric: true, render: item => <span className="ex-money">{money(item.amount)} {currency}</span>},
  ];
  return <DataTable columns={columns} rows={rejectedFirst(items)} rowKey={item => item.eventId} caption={t('Документы обмена с 1С')} empty={empty}/>;
}

export function ExchangePage({boxes, currency = 'TJS'}) {
  const [filters, setFilters] = useState({system: '', day: '', cashboxId: '', status: ''});
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Счётчики не зависят от выбранного ответа 1С, иначе по ним нельзя переключаться.
  const scope = exchangeQuery({...filters, status: ''});
  const summary = usePageData('exchange-summary?' + scope + '#' + revision, signal => api('/exchange/summary?' + scope, {signal}));
  const query = exchangeQuery(filters, page);
  const list = usePageData('exchange-documents?' + query + '#' + revision, signal => api('/exchange/documents?' + query, {signal}));
  // Пока обновляется отбор, на экране остаются прежние счётчики.
  const last = useRef(null);
  if (summary.status === 'success') last.current = summary.data;
  const data = summary.status === 'error' ? null : last.current;
  const change = next => { setFilters(value => ({...value, ...next})); setPage(1); };
  const retry = () => setRevision(value => value + 1);
  const failure = authAlarm(data);
  const filtered = filters.system || filters.day || filters.cashboxId || filters.status;
  async function save() {
    setSaving(true); setError('');
    try { await download('/exchange/documents.csv?' + exchangeQuery(filters), 'Faiza-1C.csv'); }
    catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }
  return <div className="ex-page">
    {failure && <AuthAlarm failure={failure}/>}
    <div aria-live="polite">{data && <StateBanner summary={data}/>}</div>
    {!data && <PageState state={summary} onRetry={retry} onLogin={() => window.location.reload()}/>}
    {data && <Counters summary={data} status={filters.status} onSelect={status => change({status})}/>}
    <section className="panel ex-list" aria-label={t('Документы обмена с 1С')}>
      <div className="ex-filters">
        <label className="field"><span>{t('День')}</span><input type="date" value={filters.day} max={today()} onChange={event => change({day: event.target.value})}/></label>
        <Select label={t('Касса')} value={filters.cashboxId} required={false} placeholder={t('Все кассы')} options={boxOptions(boxes)} onChange={cashboxId => change({cashboxId})}/>
        {data?.systems?.length > 1 && <Select label={t('Программа')} value={filters.system || data.system} required={false} placeholder={null} options={data.systems.map(name => [name, name])} onChange={system => change({system})}/>}
        <div className="ex-actions">
          {filtered && <button type="button" className="text-btn" onClick={() => change({system: '', day: '', cashboxId: '', status: ''})}>{t('Сбросить отбор')}</button>}
          <button type="button" className="button secondary" onClick={retry}>{t('Обновить')}</button>
          <button type="button" className="button secondary" disabled={saving} onClick={save}><Download size={18} aria-hidden="true"/>{t('Скачать CSV')}</button>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <PageState state={list} onRetry={retry} onLogin={() => window.location.reload()}>
        {list.status === 'success' && <>
          <DocumentsTable items={list.data.items} currency={currency} empty={emptyText(filters)}/>
          {list.data.total > 0 && <Pager index={list.data.page} total={list.data.total} pageSize={PAGE_SIZE} onChange={setPage}/>}
        </>}
      </PageState>
    </section>
  </div>;
}
