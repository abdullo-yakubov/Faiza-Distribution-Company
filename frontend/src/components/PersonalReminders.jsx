import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Dialog} from './Dialog.jsx';
import {Field} from './ui.jsx';
import {Clock} from './icons.jsx';
import {t} from '../i18n/index.js';

const zone = 'Asia/Dushanbe';
const keyFor = id => `faiza-personal-reminders:${id}`;
const nowInDushanbe = () => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date()).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};
const read = id => {
  try { const value = JSON.parse(localStorage.getItem(keyFor(id)) || '[]'); return Array.isArray(value) ? value.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.when === 'string') : []; }
  catch { return []; }
};

export function PersonalReminders({user}) {
  const [items, setItems] = useState(() => read(user.id));
  const [open, setOpen] = useState(false);
  const [clock, setClock] = useState(nowInDushanbe);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [when, setWhen] = useState('');
  const alerted = useRef(new Set());
  const [alert, setAlert] = useState('');
  useEffect(() => { setItems(read(user.id)); setOpen(false); alerted.current.clear(); setAlert(''); }, [user.id]);
  useEffect(() => { const timer = setInterval(() => setClock(nowInDushanbe()), 30000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    const next = items.find(item => !item.done && item.when <= clock && !alerted.current.has(item.id));
    if (!next) return;
    alerted.current.add(next.id);
    setAlert(next.title);
  }, [items, clock]);
  useEffect(() => { if (!alert) return; const timer = setTimeout(() => setAlert(''), 9000); return () => clearTimeout(timer); }, [alert]);
  const save = next => { setItems(next); localStorage.setItem(keyFor(user.id), JSON.stringify(next)); };
  const due = items.filter(item => !item.done && item.when <= clock).length;
  const ordered = [...items].sort((a, b) => a.done - b.done || a.when.localeCompare(b.when));
  const submit = event => {
    event.preventDefault();
    if (!title.trim() || !when) return;
    save([...items, {id: crypto.randomUUID(), title: title.trim(), note: note.trim(), when, done: false}]);
    setTitle(''); setNote(''); setWhen('');
  };
  return <>
    <button type="button" className="fc-menu-trigger fz-reminder-trigger" onClick={() => setOpen(true)} aria-label={t('Мои напоминания')} title={t('Мои напоминания')}>
      <Clock size={19} aria-hidden="true"/>{due > 0 && <span className="fc-badge-count" aria-label={`${due} ${t('срок наступил')}`}>{due}</span>}
    </button>
    {open && <Dialog title={t('Мои напоминания')} onClose={() => setOpen(false)}>
      <p className="muted">{t('Личные задачи по времени Душанбе (UTC+5). Хранятся в этом браузере.')}</p>
      <form onSubmit={submit} className="fz-reminder-form">
        <Field label={t('Что сделать')}><input value={title} onChange={e => setTitle(e.target.value)} required maxLength={120}/></Field>
        <Field label={t('Когда напомнить · Душанбе')}><input type="datetime-local" value={when} min={clock} onChange={e => setWhen(e.target.value)} required/></Field>
        <Field label={t('Заметка')}><textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000}/></Field>
        <button type="submit" className="button primary">{t('Добавить напоминание')}</button>
      </form>
      <h3 className="fz-reminder-heading">{t('Запланировано')}</h3>
      {ordered.length === 0 ? <p className="muted">{t('Пока нет напоминаний.')}</p> : <ul className="fz-reminder-list">{ordered.map(item => <li key={item.id} className={item.done ? 'done' : item.when <= clock ? 'due' : ''}>
        <div><strong>{item.title}</strong><time dateTime={item.when}>{item.when.replace('T', ' ')} · {t('Душанбе')}</time>{item.note && <p>{item.note}</p>}</div>
        <div className="fz-reminder-actions"><button type="button" className="button secondary" onClick={() => save(items.map(entry => entry.id === item.id ? {...entry, done: !entry.done} : entry))}>{item.done ? t('Вернуть') : t('Выполнено')}</button><button type="button" className="button secondary" onClick={() => save(items.filter(entry => entry.id !== item.id))}>{t('Удалить')}</button></div>
      </li>)}</ul>}
    </Dialog>}
    {alert && createPortal(<div className="toast fz-reminder-toast" role="status"><Clock size={18} aria-hidden="true"/><span>{t('Напоминание')}: {alert}</span><button type="button" onClick={() => setAlert('')} aria-label={t('Закрыть')}>×</button></div>, document.body)}
  </>;
}
