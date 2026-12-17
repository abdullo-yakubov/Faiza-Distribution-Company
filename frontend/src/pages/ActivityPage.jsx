import React, {useEffect, useMemo, useState} from 'react';
import {api} from '../services/api.js';
import {locale, t} from '../i18n/index.js';
import {activityIntensity as intensity, ACTIVITY_COLUMN_PX} from '../utils/activity.js';

const yearNow = () => Number(new Intl.DateTimeFormat('en-US', {timeZone: 'Asia/Dushanbe', year: 'numeric'}).format(new Date()));
const minutes = seconds => Math.round(seconds / 60);
const moduleName = module => ({operations: t('Касса'), stockdocs: t('Склад'), purchases: t('Закупки'), sales: t('Продажи'), logistics: t('Логистика'), marketing: t('Маркетинг'), hr: t('Кадры'), banks: t('Банк'), budgets: t('Бюджеты'), users: t('Сотрудники')})[module] || module;

export function ActivityPage({user}) {
  const [year, setYear] = useState(yearNow);
  const [person, setPerson] = useState('me');
  const [team, setTeam] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const canManage = user.roles.some(role => ['superadmin', 'director', 'branch_manager'].includes(role));
  useEffect(() => {
    if (!canManage) return;
    api('/activity/team', {background: true}).then(setTeam).catch(() => setTeam([]));
  }, [canManage]);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(''); setSelected('');
    const path = person === 'me' ? '/activity/me' : '/activity/employees/' + person;
    api(path + '?year=' + year, {signal: controller.signal, background: true}).then(setData).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [person, year]);
  const cells = useMemo(() => {
    if (!data?.days) return [];
    const first = new Date(data.days[0].day + 'T00:00:00Z').getUTCDay();
    return [...Array((first + 6) % 7).fill(null), ...data.days];
  }, [data]);
  const chosen = data?.days.find(day => day.day === selected);
  const focusDay = selected || (year === yearNow() ? new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Dushanbe'}).format(new Date()) : data?.days.at(-1)?.day);
  const moveDay = (event, day) => {
    const step = {ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7}[event.key];
    if (!step) return;
    event.preventDefault();
    const index = data.days.findIndex(row => row.day === day.day);
    const next = data.days[Math.max(0, Math.min(data.days.length - 1, index + step))];
    setSelected(next.day);
    requestAnimationFrame(() => document.querySelector(`[data-activity-day="${next.day}"]`)?.focus());
  };
  const maximum = Math.max(1, ...(data?.modules || []).map(row => row.actions));
  return <section className="activity-page">
    <header className="activity-hero panel">
      <div><p className="activity-eyebrow">FAIZA · {t('Активность')}</p><h2>{data?.employee?.fullName || t('Моя активность')}</h2><p>{t('Действия в приложении и завершённые операции показаны отдельно. Время — оценка взаимодействия, а не табель рабочего времени.')}</p></div>
      <div className="activity-filters">
        <label>{t('Год')}<select value={year} onChange={event => setYear(Number(event.target.value))}>{Array.from({length: Math.min(5, yearNow() - 2020 + 1)}, (_, index) => yearNow() - index).map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        {canManage && <label>{t('Сотрудник')}<select value={person} onChange={event => setPerson(event.target.value)}><option value="me">{t('Я')}</option>{team.filter(row => row.id !== user.id).map(row => <option key={row.id} value={row.id}>{row.fullName}</option>)}</select></label>}
      </div>
    </header>
    {error && <p className="error" role="alert">{error}</p>}
    {!data && !error && <p role="status">{t('Загрузка данных…')}</p>}
    {data && <>
      <div className="activity-stats">
        <article className="panel"><span>{t('Активные дни')}</span><strong>{data.totals.activeDays}</strong></article>
        <article className="panel"><span>{t('Активное время')}</span><strong>{minutes(data.totals.activeSeconds)} {t('мин')}</strong></article>
        <article className="panel"><span>{t('Завершённые операции')}</span><strong>{data.totals.completed}</strong></article>
        <article className="panel"><span>{t('Действия в системе')}</span><strong>{data.totals.actions}</strong></article>
      </div>
      <section className="panel activity-calendar-panel" aria-label={t('Годовая карта активности')}>
        <div className="panel-heading"><div><h3>{t('Годовая карта активности')}</h3><p>{t('Насыщенность показывает завершённые операции; светлая ячейка также может означать активное время без завершённых операций.')}</p></div></div>
        <div className="activity-calendar-scroll"><div className="activity-months" aria-hidden="true" style={{width: (data.days.length ? Math.ceil((cells.length) / 7) * ACTIVITY_COLUMN_PX : 0) + 'px'}}>{Array.from({length: 12}, (_, index) => <span key={index}>{new Intl.DateTimeFormat(locale, {month: 'short'}).format(new Date(Date.UTC(year, index, 1)))}</span>)}</div><div className="activity-calendar" role="group" aria-label={t('Активность по дням')}>
          {cells.map((day, index) => day ? <button key={day.day} type="button" className={'activity-cell level-' + intensity(day) + (selected === day.day ? ' selected' : '')} onClick={() => setSelected(day.day)}
            onKeyDown={event => moveDay(event, day)} data-activity-day={day.day} tabIndex={day.day === focusDay ? 0 : -1}
            aria-label={`${day.day}: ${day.completed} ${t('завершено')}, ${minutes(day.activeSeconds)} ${t('мин')}`} title={`${day.day} · ${day.completed} ${t('завершено')} · ${minutes(day.activeSeconds)} ${t('мин')}`}/> : <span key={'pad-' + index} className="activity-cell placeholder" aria-hidden="true"/>)}
        </div></div>
        {chosen && <p className="activity-day-detail" role="status"><strong>{chosen.day}</strong> · {chosen.completed} {t('завершено')} · {chosen.actions} {t('действий')} · {minutes(chosen.activeSeconds)} {t('мин')}</p>}
      </section>
      <section className="panel activity-modules"><h3>{t('По модулям')}</h3>{data.modules.length ? data.modules.map(row => <div className="activity-module" key={row.module}><div><strong>{moduleName(row.module)}</strong><span>{row.completed} {t('завершено')} · {row.actions} {t('действий')} · {minutes(row.activeSeconds)} {t('мин')}</span></div><div className="activity-track"><i style={{width: `${Math.max(2, row.actions / maximum * 100)}%`}}/></div></div>) : <p>{t('За выбранный год данных пока нет.')}</p>}</section>
      <p className="activity-policy">{t('Учитываются действия в видимой разблокированной вкладке. Фоновые запросы и простой исключены. Подробные данные хранятся')} {data.retention.detailDays} {t('дней')}, {t('дневные итоги —')} {data.retention.dailyDays} {t('дней')}. {t('Прошедшее активное время до внедрения не восстанавливается.')}</p>
    </>}
  </section>;
}
