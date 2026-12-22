import React, {useEffect, useMemo, useRef, useState} from 'react';
import {api} from '../services/api.js';
import {locale, t} from '../i18n/index.js';
import {titles, iconOf} from '../components/Shell.jsx';
import {Empty} from '../components/ui.jsx';
import {Calendar, CheckCircle, CircleDot, Clock, Gauge, RefreshCw, Sparkles} from '../components/icons.jsx';
import {today} from '../utils/format.js';
import '../styles/activity.css';
import {activityInsights, activityIntensity as intensity, ACTIVITY_COLUMN_PX, formatDuration, leadingBlanks, monthColumns} from '../utils/activity.js';

const yearNow = () => Number(today().slice(0, 4));
const units = {hours: t('ч'), minutes: t('мин')};
const duration = seconds => formatDuration(seconds, units);
// Кассовые события (операции, смены, инкассация) сервер относит к модулю operations — это «Касса».
const moduleName = module => module === 'operations' ? t('Касса') : titles[module] || t('Другое');
const moduleIcon = module => iconOf[module] || CircleDot;
const dayText = (iso, options = {day: 'numeric', month: 'long', weekday: 'long'}) => new Intl.DateTimeFormat(locale, {...options, timeZone: 'UTC'}).format(new Date(iso + 'T00:00:00Z'));
const timeText = value => new Intl.DateTimeFormat(locale, {hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dushanbe'}).format(new Date(value));
const weekdayNames = () => Array.from({length: 7}, (_, index) => new Intl.DateTimeFormat(locale, {weekday: 'short', timeZone: 'UTC'}).format(new Date(Date.UTC(2024, 0, 1 + index))));
const LEVELS = [0, 1, 2, 3, 4];

function Stat({icon: Icon, label, value, hint}) {
  return <article className="panel activity-stat">
    <span className="activity-stat-icon" aria-hidden="true"><Icon size={18}/></span>
    <div><span>{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}</div>
  </article>;
}

function DayTimeline({path, day}) {
  const [state, setState] = useState({status: 'loading'});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({status: 'loading'});
    api(`${path}/day?date=${day}`, {signal: controller.signal, background: true})
      .then(data => setState({status: 'ready', data}))
      .catch(error => { if (!controller.signal.aborted) setState({status: 'error', error}); });
    return () => controller.abort();
  }, [path, day, attempt]);
  const data = state.data;
  return <section className="panel activity-day" aria-live="polite" aria-busy={state.status === 'loading'}>
    <div className="panel-heading"><div><h3>{t('Хронология дня')}</h3><p className="activity-day-title">{dayText(day)}</p></div></div>
    {state.status === 'loading' && <p className="activity-muted" role="status">{t('Загрузка данных…')}</p>}
    {state.status === 'error' && <div className="activity-inline-error" role="alert"><p>{state.error.message}</p><button type="button" className="button secondary" onClick={() => setAttempt(value => value + 1)}><RefreshCw size={15} aria-hidden="true"/>{t('Повторить загрузку')}</button></div>}
    {data && <>
      <dl className="activity-day-facts">
        <div><dt>{t('Активное время')}</dt><dd>{duration(data.activeSeconds)}</dd></div>
        <div><dt>{t('Завершено')}</dt><dd>{data.completed}</dd></div>
        <div><dt>{t('Действий')}</dt><dd>{data.actions}</dd></div>
        <div><dt>{t('Первое и последнее действие')}</dt><dd>{data.firstAt ? `${timeText(data.firstAt)} – ${timeText(data.lastAt)}` : '—'}</dd></div>
      </dl>
      {data.modules.length > 0 && <ul className="activity-chips" aria-label={t('Время по модулям')}>{data.modules.map(row => <li key={row.module}>{moduleName(row.module)} · {duration(row.activeSeconds)}</li>)}</ul>}
      {data.events.length ? <ol className="activity-timeline">{data.events.map(event => {
        const Icon = moduleIcon(event.module);
        return <li key={event.id} className={event.completed ? 'completed' : ''}>
          <time dateTime={event.at}>{timeText(event.at)}</time>
          <span className="activity-timeline-dot" aria-hidden="true"><Icon size={14}/></span>
          <div><strong>{t(event.actionName)}</strong><span>{moduleName(event.module)}{event.entityId ? ` · №${event.entityId}` : ''}</span></div>
          {event.completed && <span className="activity-badge"><CheckCircle size={13} aria-hidden="true"/>{t('завершено')}</span>}
        </li>;
      })}</ol> : <Empty text={data.activeSeconds ? t('В этот день была работа в приложении без бизнес-действий.') : t('В этот день активности не было.')} icon={Calendar}/>}
      {data.truncated && <p className="activity-muted">{t('Показаны первые 1000 событий дня.')}</p>}
    </>}
  </section>;
}

export function ActivityPage({user}) {
  const [year, setYear] = useState(yearNow);
  const [person, setPerson] = useState('me');
  const [team, setTeam] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState('');
  const canManage = user.roles.some(role => ['superadmin', 'director', 'branch_manager'].includes(role));
  const path = person === 'me' ? '/activity/me' : '/activity/employees/' + person;
  useEffect(() => {
    if (!canManage) return;
    api('/activity/team', {background: true}).then(setTeam).catch(() => setTeam([]));
  }, [canManage]);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(''); setSelected('');
    api(path + '?year=' + year, {signal: controller.signal, background: true}).then(setData).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [path, year, attempt]);
  const now = today();
  const cells = useMemo(() => data?.days?.length ? [...Array(leadingBlanks(data.days[0].day)).fill(null), ...data.days] : [], [data]);
  const insights = useMemo(() => data ? activityInsights(data.days, now) : null, [data, now]);
  const months = useMemo(() => data ? monthColumns(data.days) : [], [data]);
  const weekdays = useMemo(weekdayNames, []);
  const lastActive = data?.days.findLast(day => day.day <= now && (day.actions > 0 || day.activeSeconds > 0))?.day;
  const defaultDay = year === yearNow() ? now : lastActive || data?.days.at(-1)?.day;
  const detailDay = selected || defaultDay;
  const elapsedDays = data ? data.days.filter(day => day.day <= now).length : 0;
  const member = team.find(row => row.id === person);
  const scrollRef = useRef(null);
  // На узком экране карта прокручивается: после загрузки показываем выбранный по умолчанию день, а не январь.
  useEffect(() => {
    const box = scrollRef.current, cell = box?.querySelector(`[data-activity-day="${defaultDay}"]`);
    if (box && cell && box.scrollWidth > box.clientWidth) box.scrollLeft = cell.offsetLeft - box.clientWidth / 2;
  }, [data, defaultDay]);
  const moveDay = (event, day) => {
    const step = {ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7, Home: -366, End: 366}[event.key];
    if (!step) return;
    event.preventDefault();
    const index = data.days.findIndex(row => row.day === day.day);
    const next = data.days[Math.max(0, Math.min(data.days.length - 1, index + step))];
    setSelected(next.day);
    requestAnimationFrame(() => document.querySelector(`[data-activity-day="${next.day}"]`)?.focus());
  };
  const modules = data ? [...data.modules].sort((a, b) => b.actions - a.actions || b.activeSeconds - a.activeSeconds) : [];
  const maximum = Math.max(1, ...modules.map(row => row.actions));
  const weekdayMax = Math.max(1, ...(insights?.weekdays || []).map(row => row.actions));
  const years = Array.from({length: Math.min(5, yearNow() - 2020 + 1)}, (_, index) => yearNow() - index);
  const cellLabel = day => `${dayText(day.day, {day: 'numeric', month: 'long'})}: ${day.completed} ${t('завершено')}, ${day.actions} ${t('действий')}, ${duration(day.activeSeconds)}`;

  return <section className="activity-page">
    <header className="activity-hero panel">
      <div>
        <p className="activity-eyebrow">FAIZA · {t('Активность')}</p>
        <h2>{person === 'me' ? user.fullName || t('Моя активность') : data?.employee?.fullName || member?.fullName || t('Активность')}</h2>
        {person !== 'me' && member?.position && <p className="activity-position">{member.position}</p>}
        <p>{t('Действия в приложении и завершённые операции показаны отдельно. Время — оценка взаимодействия, а не табель рабочего времени.')}</p>
      </div>
      <div className="activity-filters">
        <label>{t('Год')}<select value={year} onChange={event => setYear(Number(event.target.value))}>{years.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        {canManage && <label>{t('Сотрудник')}<select value={person} onChange={event => setPerson(event.target.value)}><option value="me">{t('Я')}</option>{team.filter(row => row.id !== user.id).map(row => <option key={row.id} value={row.id}>{row.fullName}</option>)}</select></label>}
      </div>
    </header>

    {error && <div className="panel activity-inline-error" role="alert"><p>{error}</p><button type="button" className="button secondary" onClick={() => setAttempt(value => value + 1)}><RefreshCw size={15} aria-hidden="true"/>{t('Повторить загрузку')}</button></div>}
    {!data && !error && <div className="activity-skeleton" role="status" aria-label={t('Загрузка данных…')}><span/><span/><span/><span/></div>}

    {data && <>
      <div className="activity-stats">
        <Stat icon={Calendar} label={t('Активные дни')} value={data.totals.activeDays} hint={`${t('из')} ${elapsedDays} ${t('дней')}`}/>
        <Stat icon={Clock} label={t('Активное время')} value={duration(data.totals.activeSeconds)} hint={`${t('в среднем')} ${duration(insights.averageSeconds)} ${t('за активный день')}`}/>
        <Stat icon={CheckCircle} label={t('Завершённые операции')} value={data.totals.completed} hint={`${data.totals.actions} ${t('действий в системе')}`}/>
        <Stat icon={Sparkles} label={t('Текущая серия')} value={`${insights.currentStreak} ${t('дн.')}`} hint={`${t('рекорд года')} — ${insights.longestStreak} ${t('дн.')}`}/>
      </div>

      <section className="panel activity-calendar-panel" aria-label={t('Годовая карта активности')}>
        <div className="panel-heading">
          <div><h3>{t('Годовая карта активности')}</h3><p>{t('Насыщенность показывает завершённые операции; светлая ячейка также может означать активное время без завершённых операций.')}</p></div>
          {insights.bestDay && <button type="button" className="activity-best" onClick={() => setSelected(insights.bestDay.day)}>
            <Gauge size={16} aria-hidden="true"/><span>{t('Лучший день')}: <strong>{dayText(insights.bestDay.day, {day: 'numeric', month: 'long'})}</strong> · {insights.bestDay.completed} {t('завершено')}</span>
          </button>}
        </div>
        <div className="activity-calendar-scroll" ref={scrollRef}>
          <div className="activity-calendar-grid">
            <div className="activity-months" aria-hidden="true" style={{width: Math.ceil(cells.length / 7) * ACTIVITY_COLUMN_PX + 'px'}}>
              {months.map(row => <span key={row.month} style={{left: row.column * ACTIVITY_COLUMN_PX + 'px'}}>{new Intl.DateTimeFormat(locale, {month: 'short', timeZone: 'UTC'}).format(new Date(Date.UTC(year, row.month, 1)))}</span>)}
            </div>
            <div className="activity-weekdays" aria-hidden="true">{weekdays.map((name, index) => <span key={name}>{index % 2 === 0 ? name : ''}</span>)}</div>
            <div className="activity-calendar" role="group" aria-label={t('Активность по дням')}>
              {cells.map((day, index) => day ? <button key={day.day} type="button"
                className={'activity-cell level-' + intensity(day) + (detailDay === day.day ? ' selected' : '') + (day.day === now ? ' today' : '') + (day.day > now ? ' future' : '')}
                disabled={day.day > now} onClick={() => setSelected(day.day)} onKeyDown={event => moveDay(event, day)} data-activity-day={day.day}
                tabIndex={day.day === detailDay ? 0 : -1} aria-pressed={detailDay === day.day} aria-label={cellLabel(day)} title={cellLabel(day)}/>
                : <span key={'pad-' + index} className="activity-cell placeholder" aria-hidden="true"/>)}
            </div>
          </div>
        </div>
        <div className="activity-legend" aria-hidden="true"><span>{t('Меньше')}</span>{LEVELS.map(level => <i key={level} className={'activity-cell level-' + level}/>)}<span>{t('Больше')}</span></div>
      </section>

      <div className="activity-columns">
        {detailDay && <DayTimeline path={path} day={detailDay}/>}
        <div className="activity-side">
          <section className="panel activity-modules">
            <h3>{t('По модулям')}</h3>
            {modules.length ? modules.map(row => {
              const Icon = moduleIcon(row.module);
              return <div className="activity-module" key={row.module}>
                <div><strong><Icon size={15} aria-hidden="true"/>{moduleName(row.module)}</strong><span>{row.completed} {t('завершено')} · {row.actions} {t('действий')} · {duration(row.activeSeconds)}</span></div>
                <div className="activity-track"><i style={{width: `${Math.max(2, row.actions / maximum * 100)}%`}}/></div>
              </div>;
            }) : <Empty text={t('За выбранный год данных пока нет.')}/>}
          </section>
          <section className="panel activity-weekday-panel">
            <h3>{t('По дням недели')}</h3>
            <div className="activity-weekday-bars">{insights.weekdays.map((row, index) => <div key={weekdays[index]} title={`${row.actions} ${t('действий')} · ${duration(row.activeSeconds)}`}>
              <span className="activity-weekday-bar"><i style={{height: `${Math.max(3, row.actions / weekdayMax * 100)}%`}}/></span>
              <small>{weekdays[index]}</small><b>{row.actions}</b>
            </div>)}</div>
          </section>
        </div>
      </div>

      <p className="activity-policy">{t('Учитываются действия в видимой разблокированной вкладке. Фоновые запросы и простой исключены. Подробные данные хранятся')} {data.retention.detailDays} {t('дней')}, {t('дневные итоги —')} {data.retention.dailyDays} {t('дней')}. {t('Прошедшее активное время до внедрения не восстанавливается.')}</p>
    </>}
  </section>;
}
