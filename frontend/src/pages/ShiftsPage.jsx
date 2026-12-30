import React, {useCallback, useEffect, useState} from 'react';
import {api} from '../services/api.js';
import {dateText, money} from '../utils/format.js';
import {Select, boxOptions} from '../components/PageParts.jsx';
import {ExportButtons, usePeriod} from '../components/Finance.jsx';
import {t} from '../i18n/index.js';
import {OpenShiftDialog, CloseShiftDialog, ReviewDifferenceDialog, canReviewShift, reviewsShifts} from '../components/ShiftDialogs.jsx';
import {StatusBadge} from '../components/StatusBadge.jsx';
import {FinancialPeriods} from '../components/FinancialPeriods.jsx';

export function ShiftsPage({boxes, currency = 'TJS', canWrite, userId = '', showPeriods = false, canManagePeriods = false}) {
  const [box, setBox] = useState(String(boxes[0]?.id || ''));
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(null);
  const [balance, setBalance] = useState(null);
  // Касса, по которой ответ уже получен: до него состояние смены неизвестно.
  const [loadedBox, setLoadedBox] = useState('');
  const [message, setMessage] = useState('');
  // 'open' | 'close' | null
  const [dialog, setDialog] = useState(null);
  // Роли берём у сервера: по ним видно, кому доступно решение по расхождению.
  const [roles, setRoles] = useState([]);
  const [pending, setPending] = useState([]);
  const [review, setReview] = useState(null);
  const reviewer = reviewsShifts(roles);
  const boxIds = boxes.map(x => x.id).join(',');
  const [period, periodInputs] = usePeriod();
  const reportQuery = new URLSearchParams({...period, cashboxId: box}).toString();

  const load = useCallback(async signal => {
    if (!box) return;
    try {
      const [report, shifts, current] = await Promise.all([api(`/reports/shifts?${reportQuery}&pageSize=100`, {signal}), api(`/shifts?cashboxId=${box}`, {signal}), api(`/cashboxes/${box}/balance`, {signal})]);
      setRows(report.items);
      setOpen(shifts.find(x => x.status === 'open') || null);
      setBalance(current.balance);
      setLoadedBox(box);
    } catch (error) {
      if (error.name !== 'AbortError') setMessage(error.message);
    }
  }, [box, reportQuery]);
  useEffect(() => {
    const controller = new AbortController();
    setMessage(''); setDialog(null);
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    api('/auth/me', {signal: controller.signal}).then(me => setRoles(me.roles || []))
      .catch(error => {if (error.name !== 'AbortError') setMessage(error.message);});
    return () => controller.abort();
  }, [userId]);

  // Ждущие решения расхождения по всем кассам, а не только по выбранной: иначе их легко пропустить.
  const loadPending = useCallback(async signal => {
    if (!reviewer || !boxIds) return;
    try {
      const lists = await Promise.all(boxIds.split(',').map(id => api(`/shifts?differenceStatus=pending&cashboxId=${id}`, {signal})));
      setPending(lists.flat());
    } catch (error) {
      if (error.name !== 'AbortError') setMessage(error.message);
    }
  }, [reviewer, boxIds]);
  useEffect(() => {
    const controller = new AbortController();
    loadPending(controller.signal);
    return () => controller.abort();
  }, [loadPending]);

  async function closeReview(text) {
    setReview(null);
    if (text) setMessage(text);
    await Promise.all([load(), loadPending()]);
  }

  async function done(text) {
    setDialog(null);
    setMessage(text);
    await Promise.all([load(), loadPending()]);
  }

  const boxOf = shift => boxes.find(x => x.id === shift.cashboxId);
  const current = open?.cashboxId === Number(box) ? open : null;
  const selected = boxes.find(x => String(x.id) === box);
  const known = loadedBox === box;
  return <section className="v5-page">
    <div className="v5-toolbar shift-toolbar">
      <Select label={t('Касса')} value={box} onChange={setBox} options={boxOptions(boxes)} placeholder=""/>
      <div className="shift-state">
        {known && <StatusBadge status={current ? 'open' : 'closed'} label={current ? t('Смена открыта') : t('Смена закрыта')}/>}
        {known && balance !== null && <span>{t('Остаток по документам:')} <strong>{money(balance)} {currency}</strong></span>}
      </div>
    </div>
    {current && <h3>{t('Текущая смена №')} {current.id} {t('от')} {dateText(current.date)}</h3>}
    {canWrite && known && !current && selected && selected.active !== false && <button type="button" className="button primary" onClick={() => setDialog('open')}>{t('Открыть смену')}</button>}
    {canWrite && current && selected && <button type="button" className="button primary" onClick={() => setDialog('close')}>{t('Закрыть смену')}</button>}
    {dialog === 'open' && <OpenShiftDialog box={selected} currency={currency} onClose={() => setDialog(null)} onDone={() => done(t('Смена открыта'))}/>}
    {dialog === 'close' && <CloseShiftDialog box={selected} currency={currency} onClose={() => setDialog(null)} onDone={() => done(t('Смена закрыта'))}/>}
    {message && <p className="form-hint" role="status">{message}</p>}
    {reviewer && pending.length > 0 && <div className="cashier-recent">
      <h3>{t('Расхождения ждут решения')}</h3>
      <ul>{pending.map(x => <li className="cashier-pending" key={x.id}>
        <span><strong>{boxOf(x)?.name}</strong><small>{dateText(x.date)}</small></span>
        <span className="cashier-sum">{money(x.closingDifference)} {currency}</span>
        {canReviewShift(roles, userId, x)
          ? <button type="button" className="button secondary" onClick={() => setReview(x)}>{t('Рассмотреть')}</button>
          : <small>{t('Свою смену проверяет другой сотрудник.')}</small>}
      </li>)}</ul>
    </div>}
    {review && boxOf(review) && <ReviewDifferenceDialog shift={review} box={boxOf(review)} currency={currency} onClose={() => closeReview()} onDone={decision => closeReview(decision === 'approve' ? t('Расхождение согласовано') : t('Расхождение отклонено'))}/>}
    <div className="table-filters report-period">{periodInputs}<ExportButtons path="shifts" name="Faiza-Shifts" query={reportQuery} onError={setMessage}/></div>
    <div className="table-scroll"><table>
      <thead><tr><th>{t('Смена')}</th><th>{t('Состояние')}</th><th className="numeric">{t('Открытие')}</th><th className="numeric">{t('Приход')}</th><th className="numeric">{t('Расход')}</th><th className="numeric">{t('По документам')}</th><th className="numeric">{t('Фактически')}</th><th className="numeric">{t('Расхождение')}</th><th>{t('Сотрудники')}</th></tr></thead>
      <tbody>{rows.map(x => <tr key={x.id}>
        <td><strong>№ {x.id}</strong><small>{dateText(x.date)}</small></td>
        <td><StatusBadge status={x.status === 'open' ? 'open' : 'closed'}/></td>
        {['opening', 'income', 'expense', 'expected', 'actual'].map(name => <td className="numeric" key={name}>{money(x[name])}</td>)}<td className={'numeric' + (Number(x.difference) ? ' shift-diff' : '')}>{money(x.difference)}<small>{x.note}</small></td><td><small>{x.openedBy}</small>{x.closedBy && <small>{x.closedBy}</small>}</td>
      </tr>)}</tbody>
    </table>{!rows.length && <div className="empty">{t('За выбранный период смен нет.')}</div>}</div>
    {showPeriods && <FinancialPeriods boxes={boxes} userId={userId} canManage={canManagePeriods}/>}
  </section>;
}
