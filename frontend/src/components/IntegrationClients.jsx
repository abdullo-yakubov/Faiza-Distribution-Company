import React, {useEffect, useState} from 'react';
import {api} from '../services/api.js';
import {t} from '../i18n/index.js';
import {dateTimeText} from '../utils/format.js';

// Понятные названия областей доступа Integration API (коды остаются в подсказке и в запросе).
const scopeInfo = {
  'contract:read': [t('Чтение контракта API'), t('Версия и описание обмена')],
  'counterparties:write': [t('Запись контрагентов'), t('Создание и обновление клиентов и поставщиков')],
  'settlements:write': [t('Запись задолженностей'), t('Передача дебиторской и кредиторской задолженности')],
  'payments:read': [t('Чтение оплат'), t('Проведённые кассовые документы разрешённых касс')],
  'events:read': [t('Чтение событий'), t('Лента событий проведения и сторно')],
  'exchanges:read': [t('Чтение журнала обмена'), t('Попытки обмена и их результаты')],
  'acknowledgements:write': [t('Приём ответов 1С'), t('Отметки о том, принят или отклонён переданный документ')],
};
const scopeName = scope => scopeInfo[scope]?.[0] || scope;

export function IntegrationClients() {
  const [state, setState] = useState({status: 'loading'});
  const [users, setUsers] = useState([]);
  const [userQuery, setUserQuery] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issued, setIssued] = useState(null);
  const [audit, setAudit] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    api('/integration-clients', {signal: controller.signal}).then(data => setState({status: 'success', data})).catch(failure => { if (failure.name !== 'AbortError') setState({status: 'error', error: failure}); });
    return () => controller.abort();
  }, [reload]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => api('/users?pageSize=100&q=' + encodeURIComponent(userQuery), {signal: controller.signal})
      .then(data => setUsers(data.items || [])).catch(() => {}), 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [userQuery]);
  async function run(action) {
    if (busy) return;
    setBusy(true); setError(''); setIssued(null);
    try { const result = await action(); if (result?.secret) setIssued(result); setReload(value => value + 1); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function create(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {name: form.get('name'), system: form.get('system'), serviceUserId: form.get('serviceUserId'), scopes: form.getAll('scopes'), rateLimitPerMinute: Number(form.get('rateLimitPerMinute'))};
    if (!body.scopes.length) { setError(t('Выберите хотя бы одну область доступа.')); return; }
    await run(() => api('/integration-clients', {method: 'POST', body}));
  }
  async function loadAudit(id) {
    setAudit({id, status: 'loading'});
    try { const data = await api('/audit?entity=integration_client&entityId=' + id + '&pageSize=50'); setAudit({id, status: 'success', data}); }
    catch (failure) { setAudit({id, status: 'error', error: failure}); }
  }
  const data = state.data;
  return <section className="panel"><div className="panel-heading"><div><h2>{t('Интеграционные клиенты')}</h2><p>{t('Секрет показывается только один раз после создания или ротации.')}</p></div></div>
    {state.status === 'loading' && <p role="status">{t('Загрузка…')}</p>}
    {state.status === 'error' && <p className="error" role="alert">{state.error.message}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {issued && <div className="panel" role="alert"><h3>{t('Сохраните новые учётные данные сейчас')}</h3><p>{t('После закрытия этого блока секрет нельзя получить повторно.')}</p><label className="field"><span>{t('Идентификатор клиента')}</span><input readOnly value={issued.client.clientId}/></label><label className="field"><span>{t('Секрет')}</span><input readOnly value={issued.secret} onFocus={event => event.target.select()}/></label><button className="button secondary" onClick={() => setIssued(null)}>{t('Я сохранил секрет')}</button></div>}
    {data && <><form className="v5-form" onSubmit={create}><h3>{t('Создать клиента')}</h3><div className="form-row"><label className="field"><span>{t('Название')}</span><input name="name" required maxLength={100}/></label><label className="field"><span>{t('Код системы')}</span><input name="system" required maxLength={30} pattern="[a-z0-9_-]+"/></label><label className="field"><span>{t('Поиск сотрудника')}</span><input value={userQuery} onChange={event => setUserQuery(event.target.value)} maxLength={160} placeholder={t('Имя или логин')}/></label><label className="field"><span>{t('Служебная учётная запись')}</span><select aria-label={t('Служебная учётная запись')} name="serviceUserId" required defaultValue=""><option value="">{t('Выберите сотрудника')}</option>{users.filter(user => user.active).map(user => <option key={user.id} value={user.id}>{user.fullName} ({user.login})</option>)}</select></label><label className="field"><span>{t('Лимит запросов в минуту')}</span><input name="rateLimitPerMinute" type="number" min="1" max="1000" defaultValue="60" required/></label></div>
      <fieldset><legend>{t('Области доступа')}</legend><div className="form-row">{data.scopes.map(scope => <label key={scope} className="scope-option" title={scope}><input type="checkbox" name="scopes" value={scope}/> <span><strong>{scopeName(scope)}</strong><small>{scopeInfo[scope]?.[1]}</small></span></label>)}</div></fieldset><button className="button primary" disabled={busy}>{t('Создать клиента')}</button></form>
      <div className="table-scroll"><table><thead><tr><th scope="col">{t('Клиент')}</th><th scope="col">{t('Система')}</th><th scope="col">{t('Служебная учётная запись')}</th><th scope="col">{t('Области доступа')}</th><th scope="col">{t('Состояние')}</th><th scope="col">{t('Действия')}</th></tr></thead><tbody>{data.items.map(client => <tr key={client.id}><td><strong>{client.name}</strong><small>{client.clientId}</small></td><td>{client.system}</td><td>{client.serviceUser?.fullName || '—'}</td><td>{client.scopes.map(scopeName).join(', ')}</td><td>{client.active ? t('Активен') : t('Отключён')}{client.rotationPending && <small>{t('Ротация до')} {dateTimeText(client.previousSecretExpiresAt)}</small>}</td><td><div className="row-actions"><button className="text-btn" onClick={() => loadAudit(client.id)}>{t('История')}</button>{client.active && <><button className="text-btn" disabled={busy || client.rotationPending} onClick={() => run(() => api(`/integration-clients/${client.id}/rotate`, {method: 'POST', body: {windowHours: 24}}))}>{t('Ротировать')}</button>{client.rotationPending && <button className="text-btn" disabled={busy} onClick={() => run(() => api(`/integration-clients/${client.id}/finish-rotation`, {method: 'POST'}))}>{t('Завершить ротацию')}</button>}<button className="text-btn" disabled={busy} onClick={() => { if (window.confirm(t('Отключить интеграционного клиента?'))) run(() => api(`/integration-clients/${client.id}/deactivate`, {method: 'POST'})); }}>{t('Отключить')}</button></>}</div></td></tr>)}</tbody></table></div>
      {audit && <div role="region" aria-label={t('История клиента')}><h3>{t('История клиента')} #{audit.id}</h3>{audit.status === 'loading' && <p>{t('Загрузка…')}</p>}{audit.status === 'error' && <p className="error" role="alert">{audit.error.message}</p>}{audit.status === 'success' && (audit.data.items.length ? <ol>{audit.data.items.map(event => <li key={event.id}>{dateTimeText(event.createdAt)} · {event.actionName} · {event.userName}</li>)}</ol> : <p>{t('Событий пока нет.')}</p>)}</div>}</>}
  </section>;
}
