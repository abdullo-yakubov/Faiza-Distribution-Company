import React, {useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Clock, CheckCircle, Wallet} from './icons.jsx';
import {useServerClock} from '../hooks/useWorkplace.js';
import {t, locale} from '../i18n/index.js';

const zones = [['Asia/Dushanbe', t('Душанбе')], ['Europe/Moscow', t('Москва')], ['Asia/Dubai', t('Дубай')], ['Asia/Shanghai', t('Пекин')]];
const clockText = (date, timeZone, withSeconds) => new Intl.DateTimeFormat(locale, {timeZone, hour: '2-digit', minute: '2-digit', ...(withSeconds ? {second: '2-digit'} : {}), hourCycle: 'h23'}).format(date);
const hourIn = (date, timeZone) => Number(new Intl.DateTimeFormat('en-US', {timeZone, hour: '2-digit', hourCycle: 'h23'}).format(date));

export function elapsedText(ms) {
  const total = Math.max(0, Math.floor(ms / 60000)), h = Math.floor(total / 60), m = total % 60;
  return h + ' ' + t('ч') + ' ' + String(m).padStart(2, '0') + ' ' + t('мин');
}

// Часы в шапке: по щелчку открывают панель с временем нескольких поясов и состоянием смены.
export function Clock24({shiftOpenedAt}) {
  const now = useServerClock();
  const date = new Date(now);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const button = useRef(null), panel = useRef(null), id = useId();
  const hour = hourIn(date, 'Asia/Dushanbe');
  const night = hour >= 19 || hour < 6;
  const close = (restore = true) => { setOpen(false); if (restore) button.current?.focus(); };

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = button.current.getBoundingClientRect(), width = Math.min(340, window.innerWidth - 16);
      setPos({top: r.bottom + 8, left: Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)), width});
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const outside = e => { if (!panel.current?.contains(e.target) && !button.current?.contains(e.target)) close(false); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [open]);

  const day = new Intl.DateTimeFormat(locale, {timeZone: 'Asia/Dushanbe', weekday: 'short', day: 'numeric', month: 'short'}).format(date);
  const fullDate = new Intl.DateTimeFormat(locale, {timeZone: 'Asia/Dushanbe', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}).format(date);
  const opened = shiftOpenedAt ? Date.parse(/Z|[+-]\d\d:?\d\d$/.test(shiftOpenedAt) ? shiftOpenedAt : shiftOpenedAt + 'Z') : NaN;

  return <>
    <button type="button" ref={button} className={'fc-clock fc-clock-button' + (night ? ' is-night' : '')} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      title={t('Время Душанбе (UTC+5) по часам сервера')} onClick={() => setOpen(v => !v)}>
      <span className="fc-clock-icon" aria-hidden="true"><Clock size={17}/></span>
      <time dateTime={date.toISOString()}><strong>{clockText(date, 'Asia/Dushanbe', true)}</strong><span>{day} · {t('Душанбе')}</span></time>
    </button>
    {open && createPortal(<div ref={panel} id={id} tabIndex={-1} role="dialog" aria-label={t('Время и дата')} className={'clock-pop' + (night ? ' is-night' : '')}
      style={pos ? {top: pos.top, left: pos.left, width: pos.width} : {visibility: 'hidden'}}>
      <p className="clock-pop-city">{t('Душанбе')} · UTC+5</p>
      <time className="clock-pop-time" dateTime={date.toISOString()}>{clockText(date, 'Asia/Dushanbe', true)}</time>
      <p className="clock-pop-date">{fullDate}</p>
      <ul className="clock-pop-zones">{zones.slice(1).map(([zone, name]) => <li key={zone}><span>{name}</span><strong>{clockText(date, zone, false)}</strong></li>)}</ul>
      <p className="clock-pop-sync"><CheckCircle size={15} aria-hidden="true"/>{t('Синхронизировано с сервером')}</p>
      {Number.isFinite(opened) && <div className="clock-pop-shift">
        <p><Wallet size={15} aria-hidden="true"/>{t('Смена открыта')}: <strong>{elapsedText(now - opened)}</strong></p>
        <small>{t('Не забудьте закрыть кассовую смену до конца рабочего дня.')}</small>
      </div>}
    </div>, document.body)}
  </>;
}
