import React, {useCallback, useEffect, useRef, useState} from 'react';
import {api, download, uploadBinary} from '../services/api.js';
import {t} from '../i18n/index.js';
import {dateText} from '../utils/format.js';
import {contractTypes, employmentStatuses, historyKinds, labelOf, leaveKinds, maskSensitive, normalizePhone, phoneValid} from '../utils/hr.js';
import {formatEmployeeAddress, parseEmployeeAddress} from '../utils/employeeAddress.js';

const emptyForm = {
  birthDate: '', phone: '', phone2: '', personalEmail: '', address: '', addressCity: '', addressStreet: '', addressBuilding: '', addressApartment: '', emergencyName: '', emergencyPhone: '', emergencyRelation: '',
  passport: '', taxId: '', salary: '', position: '', department: '', branchId: '', hireDate: '', contractType: 'permanent',
  employmentStatus: 'active', dismissalDate: '', dismissalReason: '', education: [], experience: [], skills: '',
};

function toForm(card) {
  const p = card.personal || {}, e = card.employment || {}, r = card.resumeData || {}, s = card.sensitive;
  return {
    ...emptyForm,
    birthDate: p.birthDate || '', phone: p.phone || '', phone2: p.phone2 || '', personalEmail: p.personalEmail || '', address: p.address || '',
    ...Object.fromEntries(Object.entries(parseEmployeeAddress(p.address)).filter(([key]) => key !== 'legacy').map(([key, value]) => ['address' + key[0].toUpperCase() + key.slice(1), value])),
    emergencyName: p.emergencyName || '', emergencyPhone: p.emergencyPhone || '', emergencyRelation: p.emergencyRelation || '',
    passport: s?.passport || '', taxId: s?.taxId || '', salary: s?.salary || '',
    position: e.position || '', department: e.department || '', branchId: e.branchId ? String(e.branchId) : '', hireDate: e.hireDate || '',
    contractType: e.contractType || 'permanent', employmentStatus: e.employmentStatus || 'active', dismissalDate: e.dismissalDate || '', dismissalReason: e.dismissalReason || '',
    education: (r.education || []).map(x => ({...x})), experience: (r.experience || []).map(x => ({...x})), skills: r.skills || '',
  };
}

const orNull = value => (value === '' || value === undefined ? null : value);

// Кадровая карточка сотрудника. self — «Моя карточка» (только чтение); иначе права определяет сервер (card.canWrite, card.level).
export function HrCard({userId, self = false, branches = [], onChanged, onBack}) {
  const [card, setCard] = useState(null), [form, setForm] = useState(emptyForm), [tab, setTab] = useState('personal');
  const [revealed, setRevealed] = useState(false), [touched, setTouched] = useState({});
  const [leaves, setLeaves] = useState(null), [history, setHistory] = useState(null), [leave, setLeave] = useState({kind: 'vacation', startDate: '', endDate: '', note: ''});
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const file = useRef(null);
  const base = self ? '/hr/me' : '/hr/employees/' + userId;

  const load = useCallback(async (reveal = false) => {
    setError('');
    try {
      const data = await api(base + (reveal ? '?reveal=true' : ''));
      setCard(data); setForm(toForm(data)); setRevealed(reveal); setTouched({});
    } catch (e) { setError(e.message); }
  }, [base]);
  useEffect(() => { setCard(null); setLeaves(null); setHistory(null); setTab(self ? 'personal' : 'work'); load(false); }, [load, self]);
  useEffect(() => { if (card && card.level !== 'full' && tab !== 'work') setTab('work'); }, [card, tab]);

  const full = card?.level === 'full', canWrite = !self && card?.canWrite === true;
  const id = self ? card?.userId : userId;
  useEffect(() => {
    if (!full || !id) return;
    if (tab === 'leaves' && leaves === null) api('/hr/employees/' + id + '/leaves').then(setLeaves).catch(e => setError(e.message));
    if (tab === 'history' && history === null) api('/hr/employees/' + id + '/history').then(setHistory).catch(e => setError(e.message));
  }, [tab, full, id, leaves, history]);
  useEffect(() => { if (card?.level === 'employment' && tab === 'history' && history === null) api('/hr/employees/' + id + '/history').then(setHistory).catch(e => setError(e.message)); }, [card, tab, history, id]);

  const run = async (action, done) => {
    setBusy(true); setError(''); setNotice('');
    try { await action(); if (done) setNotice(done); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const set = (name, value) => setForm(f => ({...f, [name]: value}));
  const setSensitive = (name, value) => { set(name, value); setTouched(x => ({...x, [name]: true})); };
  const reveal = () => run(() => load(true));
  const hide = () => load(false);

  const save = event => {
    event.preventDefault();
    if (![form.phone, form.phone2, form.emergencyPhone].every(phoneValid)) { setError(t('Телефон указывается в формате +992XXXXXXXXX.')); return; }
    if (form.phone && normalizePhone(form.phone) === normalizePhone(form.phone2)) { setError(t('Основной и дополнительный телефоны должны различаться.')); return; }
    if (card.personal?.phone && !form.phone || card.personal?.phone2 && !form.phone2) { setError(t('Сохранённый телефон нельзя удалить, его можно только заменить.')); return; }
    const addressValues = {city: form.addressCity, street: form.addressStreet, building: form.addressBuilding, apartment: form.addressApartment};
    const addressChanged = Object.values(addressValues).some(value => value.trim());
    const address = addressChanged ? formatEmployeeAddress(addressValues) : form.address;
    if (addressChanged && !address) { setError(t('Укажите город, улицу и дом; квартиру можно оставить пустой.')); return; }
    const sens = name => (touched[name] ? form[name] : null);
    const body = {
      birthDate: orNull(form.birthDate), phone: orNull(form.phone), phone2: orNull(form.phone2), personalEmail: orNull(form.personalEmail), address: orNull(address),
      emergencyName: orNull(form.emergencyName), emergencyPhone: orNull(form.emergencyPhone), emergencyRelation: orNull(form.emergencyRelation),
      passport: sens('passport'), taxId: sens('taxId'), salary: sens('salary'),
      position: orNull(form.position), department: orNull(form.department), branchId: form.branchId ? Number(form.branchId) : null, hireDate: orNull(form.hireDate),
      contractType: form.contractType, employmentStatus: form.employmentStatus, dismissalDate: orNull(form.dismissalDate), dismissalReason: orNull(form.dismissalReason),
      education: form.education, experience: form.experience, skills: orNull(form.skills),
    };
    run(async () => {
      await api('/hr/employees/' + userId, {method: 'PUT', body});
      setHistory(null); await load(false); onChanged?.();
    }, t('Карточка сохранена.'));
  };

  const addLeave = event => {
    event.preventDefault();
    run(async () => {
      await api('/hr/employees/' + userId + '/leaves', {method: 'POST', body: {kind: leave.kind, startDate: leave.startDate, endDate: leave.endDate, note: orNull(leave.note)}});
      setLeave({kind: 'vacation', startDate: '', endDate: '', note: ''}); setLeaves(await api('/hr/employees/' + userId + '/leaves'));
    }, t('Отпуск добавлен.'));
  };

  const upload = event => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    if (picked.size > 5 * 1024 * 1024) { setError(t('Резюме должно быть не больше 5 МБ.')); return; }
    run(async () => { await uploadBinary('/hr/employees/' + userId + '/resume?name=' + encodeURIComponent(picked.name), picked, {method: 'POST'}); await load(revealed); }, t('Резюме загружено.'));
  };
  const getResume = () => run(() => download('/hr/employees/' + id + '/resume', card.resumeData?.file?.fileName || 'resume.pdf'));

  const dis = !canWrite || busy;
  const text = (name, label, props = {}) => <label className="field"><span>{label}</span>
    <input value={form[name]} disabled={dis} onChange={e => set(name, e.target.value)} {...props}/></label>;
  const secret = (name, label, present, props = {}) => <div className="field hr-secret"><span id={'hr-' + name}>{label}</span>
    {revealed && canWrite
      ? <input aria-labelledby={'hr-' + name} value={form[name]} onChange={e => setSensitive(name, e.target.value)} disabled={busy} {...props}/>
      : <output aria-labelledby={'hr-' + name}>{maskSensitive(card?.sensitive?.[name], revealed, present)}</output>}
    {canWrite && !revealed && <input aria-label={label + ' ' + t('(новое значение)')} placeholder={t('Новое значение; пусто — не менять')} value={touched[name] ? form[name] : ''} onChange={e => setSensitive(name, e.target.value)} disabled={busy} {...props}/>}
  </div>;

  const tabs = full ? [['personal', t('Личные данные')], ['work', t('Работа')], ['resume', t('Резюме')], ['leaves', t('Отпуска')], ['history', t('История')]] : [['work', t('Работа')], ['history', t('История')]];
  const list = (name, fields, blank) => <div className="hr-entries">{form[name].map((row, i) => <div className="hr-entry" key={i}>
    {fields.map(([key, label, type]) => <label className="field" key={key}><span>{label}</span>
      <input type={type || 'text'} value={row[key] ?? ''} disabled={dis} maxLength={type ? undefined : 160}
        onChange={e => set(name, form[name].map((r, j) => j === i ? {...r, [key]: type ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value} : r))}/></label>)}
    {canWrite && <button type="button" className="text-btn" onClick={() => set(name, form[name].filter((_, j) => j !== i))}>{t('Удалить запись')}</button>}
  </div>)}
    {canWrite && form[name].length < 20 && <button type="button" className="button secondary small" onClick={() => set(name, [...form[name], blank])}>{t('Добавить запись')}</button>}
  </div>;

  if (!card) return <section className="panel hr-card">{error ? <p className="error" role="alert">{error}</p> : <p className="muted" role="status">{t('Загрузка карточки…')}</p>}{onBack && <button className="button secondary" onClick={onBack}>{t('К списку')}</button>}</section>;

  const kinds = historyKinds();
  return <section className="panel hr-card" aria-label={t('Кадровая карточка')}>
    <div className="panel-heading">
      <div><h2>{card.fullName}</h2><p>{card.employeeCode || '—'}{card.login ? ' · ' + card.login : ''}</p></div>
      <div className="row-actions">
        {full && (revealed
          ? <button type="button" className="button secondary" onClick={hide} disabled={busy}>{t('Скрыть')}</button>
          : <button type="button" className="button secondary" onClick={reveal} disabled={busy} title={t('Просмотр записывается в журнал аудита')}>{t('Показать')}</button>)}
        {onBack && <button type="button" className="button secondary" onClick={onBack}>{t('К списку')}</button>}
      </div>
    </div>
    {full && <div className="row-actions hr-contacts">
      {card.personal?.phone && <a className="button secondary small" href={'tel:' + card.personal.phone}>{t('Позвонить на основной номер')}: {card.personal.phone}</a>}
      {card.personal?.phone2 && <a className="button secondary small" href={'tel:' + card.personal.phone2}>{t('Позвонить на дополнительный номер')}: {card.personal.phone2}</a>}
      {!(card.personal?.phone && card.personal?.phone2) && <p className="warning" role="note">{t('Не заполнены контактные телефоны.')}</p>}
    </div>}
    <div className="company-tabs" role="tablist" aria-label={t('Разделы карточки')}>
      {tabs.map(([key, label]) => <button type="button" role="tab" id={'hr-tab-' + key} aria-selected={tab === key} aria-controls="hr-panel" key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>)}
    </div>
    <div id="hr-panel" role="tabpanel" aria-labelledby={'hr-tab-' + tab} className="hr-body">
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      <form onSubmit={save} id="hr-form">
        {tab === 'personal' && full && <>
          <div className="fz-profile-form">
            {text('birthDate', t('Дата рождения'), {type: 'date'})}
            {text('phone', t('Основной телефон'), {type: 'tel', placeholder: '+992…', maxLength: 20})}
            {text('phone2', t('Дополнительный телефон'), {type: 'tel', placeholder: '+992…', maxLength: 20})}
            {text('personalEmail', t('Личная почта'), {type: 'email', maxLength: 254})}
            {parseEmployeeAddress(form.address).legacy && <p className="muted">{t('Прежний адрес')}: {form.address}</p>}
            {text('addressCity', t('Город'), {maxLength: 80})}
            {text('addressStreet', t('Улица'), {maxLength: 120})}
            {text('addressBuilding', t('Дом'), {maxLength: 30})}
            {text('addressApartment', t('Квартира'), {maxLength: 20})}
          </div>
          <h3>{t('Контакт на случай экстренной ситуации')}</h3>
          <div className="fz-profile-form">
            {text('emergencyName', t('Имя контакта'), {maxLength: 160})}
            {text('emergencyPhone', t('Телефон контакта'), {type: 'tel', placeholder: '+992…', maxLength: 20})}
            {text('emergencyRelation', t('Кем приходится'), {maxLength: 60})}
          </div>
          <h3>{t('Документы (конфиденциально)')}</h3>
          <div className="fz-profile-form">
            {secret('passport', t('Паспорт (серия и номер)'), card.personal?.hasPassport, {maxLength: 20})}
            {secret('taxId', t('ИНН'), card.personal?.hasTaxId, {maxLength: 9, inputMode: 'numeric'})}
          </div>
        </>}
        {tab === 'work' && <>
          {full ? <div className="fz-profile-form">
            {text('position', t('Должность'), {maxLength: 120})}
            {text('department', t('Подразделение'), {maxLength: 120})}
            <label className="field"><span>{t('Филиал')}</span><select value={form.branchId} disabled={dis} onChange={e => set('branchId', e.target.value)}>
              <option value="">{t('Не указан')}</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            {text('hireDate', t('Дата приёма'), {type: 'date'})}
            <label className="field"><span>{t('Тип договора')}</span><select value={form.contractType} disabled={dis} onChange={e => set('contractType', e.target.value)}>
              {contractTypes().map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="field"><span>{t('Статус')}</span><select value={form.employmentStatus} disabled={dis} onChange={e => set('employmentStatus', e.target.value)}>
              {employmentStatuses().map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {form.employmentStatus === 'dismissed' && <>
              {text('dismissalDate', t('Дата увольнения'), {type: 'date'})}
              {text('dismissalReason', t('Причина увольнения'), {maxLength: 500, required: true})}
            </>}
            {secret('salary', t('Оклад, TJS'), card.employment?.hasSalary, {inputMode: 'decimal', maxLength: 14})}
          </div> : <dl>
            <dt>{t('Должность')}</dt><dd>{card.employment?.position || '—'}</dd>
            <dt>{t('Подразделение')}</dt><dd>{card.employment?.department || '—'}</dd>
            <dt>{t('Филиал')}</dt><dd>{card.employment?.branchName || '—'}</dd>
            <dt>{t('Дата приёма')}</dt><dd>{card.employment?.hireDate ? dateText(card.employment.hireDate) : '—'}</dd>
            <dt>{t('Тип договора')}</dt><dd>{labelOf(contractTypes(), card.employment?.contractType)}</dd>
            <dt>{t('Статус')}</dt><dd>{labelOf(employmentStatuses(), card.employment?.employmentStatus)}</dd>
          </dl>}
        </>}
        {tab === 'resume' && full && <>
          <h3>{t('Образование')}</h3>
          {list('education', [['institution', t('Учебное заведение')], ['specialty', t('Специальность')], ['yearFrom', t('Год начала'), 'number'], ['yearTo', t('Год окончания'), 'number']], {institution: '', specialty: '', yearFrom: null, yearTo: null})}
          <h3>{t('Опыт работы')}</h3>
          {list('experience', [['company', t('Организация')], ['position', t('Должность')], ['yearFrom', t('Год начала'), 'number'], ['yearTo', t('Год окончания'), 'number']], {company: '', position: '', yearFrom: null, yearTo: null})}
          <label className="field"><span>{t('Навыки')}</span><textarea value={form.skills} disabled={dis} maxLength={2000} onChange={e => set('skills', e.target.value)}/></label>
        </>}
        {canWrite && tab !== 'leaves' && tab !== 'history' && <div className="modal-actions"><button className="button primary" disabled={busy}>{t('Сохранить')}</button></div>}
      </form>
      {tab === 'resume' && full && <div className="hr-file">
        <h3>{t('Файл резюме (PDF)')}</h3>
        {card.resumeData?.file ? <p>{card.resumeData.file.fileName} · {Math.ceil(card.resumeData.file.size / 1024)} {t('КБ')} · {dateText(card.resumeData.file.uploadedAt)}</p> : <p className="muted">{t('Резюме не загружено.')}</p>}
        <div className="row-actions">
          {card.resumeData?.file && <button type="button" className="button secondary" disabled={busy} onClick={getResume}>{t('Скачать')}</button>}
          {canWrite && <>
            <input ref={file} type="file" accept="application/pdf,.pdf" hidden onChange={upload} aria-label={t('Файл резюме (PDF)')}/>
            <button type="button" className="button secondary" disabled={busy} onClick={() => file.current?.click()}>{card.resumeData?.file ? t('Заменить файл') : t('Загрузить файл')}</button>
          </>}
        </div>
        <small className="muted">{t('Только PDF, не больше 5 МБ.')}</small>
      </div>}
      {tab === 'leaves' && full && <>
        {canWrite && <form onSubmit={addLeave} className="fz-profile-form">
          <label className="field"><span>{t('Вид')}</span><select value={leave.kind} onChange={e => setLeave({...leave, kind: e.target.value})}>{leaveKinds().map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field"><span>{t('Начало')}</span><input type="date" required value={leave.startDate} onChange={e => setLeave({...leave, startDate: e.target.value})}/></label>
          <label className="field"><span>{t('Окончание')}</span><input type="date" required value={leave.endDate} onChange={e => setLeave({...leave, endDate: e.target.value})}/></label>
          <label className="field"><span>{t('Примечание')}</span><input maxLength={500} value={leave.note} onChange={e => setLeave({...leave, note: e.target.value})}/></label>
          <div><button className="button primary" disabled={busy}>{t('Добавить отпуск')}</button></div>
        </form>}
        <div className="table-scroll"><table>
          <thead><tr><th>{t('Вид')}</th><th>{t('Начало')}</th><th>{t('Окончание')}</th><th>{t('Примечание')}</th></tr></thead>
          <tbody>{(leaves || []).map(x => <tr key={x.id}><td>{labelOf(leaveKinds(), x.kind)}</td><td>{dateText(x.startDate)}</td><td>{dateText(x.endDate)}</td><td>{x.note || '—'}</td></tr>)}</tbody>
        </table>{leaves && !leaves.length && <p className="muted hr-empty">{t('Отпусков нет.')}</p>}</div>
      </>}
      {tab === 'history' && <div className="table-scroll"><table>
        <thead><tr><th>{t('Дата')}</th><th>{t('Что изменено')}</th><th>{t('Было')}</th><th>{t('Стало')}</th><th>{t('Кто изменил')}</th></tr></thead>
        <tbody>{(history || []).map(x => <tr key={x.id}><td>{dateText(x.changedAt)}</td><td>{kinds[x.kind] || x.kind}</td><td>{x.oldValue || '—'}</td><td>{x.newValue || '—'}{x.note ? ' (' + x.note + ')' : ''}</td><td>{x.changedBy || '—'}</td></tr>)}</tbody>
      </table>{history && !history.length && <p className="muted hr-empty">{t('Изменений пока нет.')}</p>}</div>}
      {!revealed && full && tab === 'personal' && <p className="muted">{t('Паспорт и ИНН скрыты. Нажмите «Показать»: просмотр записывается в журнал аудита.')}</p>}
    </div>
  </section>;
}

