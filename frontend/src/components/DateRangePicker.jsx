import React, {useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Calendar, ChevronLeft, ChevronRight} from './icons.jsx';
import {today, dateText} from '../utils/format.js';
import {addMonths, clampDate, inRange, isIso, isWeekend, monthGrid, monthKey, moveFocus, pickDate, presetRange} from '../utils/dateRange.js';
import {t, locale} from '../i18n/index.js';

const presets = [['today', t('Сегодня')], ['week', t('Неделя')], ['month', t('Месяц')], ['quarter', t('Квартал')]];
const utc = iso => new Date(iso + 'T00:00:00Z');
const fmt = (options, iso) => new Intl.DateTimeFormat(locale, {timeZone: 'UTC', ...options}).format(utc(iso));

// Календарь выбора периода. Значения — строки YYYY-MM-DD; onChange получает {from, to}.
export function DateRangePicker({from, to, onChange, min, max = today(), label = t('Период'), className = ''}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(to || max);
  const [focus, setFocus] = useState(to || max);
  const [anchor, setAnchor] = useState(null);
  const [hover, setHover] = useState(null);
  const [pos, setPos] = useState(null);
  const button = useRef(null), panel = useRef(null), id = useId();
  const current = today();

  const close = (restore = true) => { setOpen(false); setAnchor(null); setHover(null); if (restore) button.current?.focus(); };
  const openPanel = () => { const start = clampDate(to && isIso(to) ? to : max, min, max); setView(start); setFocus(start); setAnchor(null); setOpen(true); };

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = button.current.getBoundingClientRect(), width = Math.min(340, window.innerWidth - 16);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const below = window.innerHeight - r.bottom, top = below > 420 || r.top < 420 ? r.bottom + 6 : Math.max(8, r.top - 426);
      setPos({left, top, width});
    };
    place();
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = e => { if (!panel.current?.contains(e.target) && !button.current?.contains(e.target)) close(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  useEffect(() => { if (open && pos) panel.current?.querySelector('[data-day][tabindex="0"]')?.focus({preventScroll: true}); }, [open, !!pos, focus]);

  const weeks = useMemo(() => monthGrid(view), [monthKey(view)]);
  const apply = range => { onChange(range); close(); };
  const choose = iso => {
    const result = pickDate(anchor, iso, min, max);
    if (result.range) apply(result.range); else { setAnchor(result.anchor); setFocus(iso); }
  };
  const shiftMonth = delta => { const next = addMonths(view, delta); setView(next); setFocus(clampDate(next, min, max)); };
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    const next = moveFocus(focus, e.key);
    if (!next) return;
    e.preventDefault();
    const target = clampDate(next, min, max);
    setFocus(target); setView(target); if (anchor) setHover(target);
  };

  const preview = anchor ? (hover && hover < anchor ? {from: hover, to: anchor} : {from: anchor, to: hover || anchor}) : {from, to};
  const names = Array.from({length: 7}, (_, i) => fmt({weekday: 'short'}, `2026-12-${String(7 + i).padStart(2, '0')}`));
  const full = Array.from({length: 7}, (_, i) => fmt({weekday: 'long'}, `2026-12-${String(7 + i).padStart(2, '0')}`));
  const summary = from && to ? (from === to ? dateText(from) : dateText(from) + ' — ' + dateText(to)) : t('Выберите период');

  return <div className={'drp ' + className}>
    <button type="button" ref={button} className="drp-trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-label={label + ': ' + summary} onClick={() => open ? close(false) : openPanel()}>
      <Calendar size={17} aria-hidden="true"/><span>{summary}</span>
    </button>
    {open && createPortal(<div ref={panel} id={id} role="dialog" aria-label={t('Выбор периода')} className="drp-panel" style={pos ? {left: pos.left, top: pos.top, width: pos.width} : {visibility: 'hidden'}} onKeyDown={onKey}>
      <div className="drp-presets">{presets.map(([kind, text]) => {
        const range = presetRange(kind, max), on = range.from === from && range.to === to;
        return <button key={kind} type="button" className={on ? 'selected' : ''} aria-pressed={on} onClick={() => apply({from: clampDate(range.from, min, max), to: range.to})}>{text}</button>;
      })}</div>
      <div className="drp-head">
        <button type="button" className="icon-btn" aria-label={t('Предыдущий месяц')} onClick={() => shiftMonth(-1)}><ChevronLeft size={18}/></button>
        <strong aria-live="polite">{fmt({month: 'long', year: 'numeric'}, view)}</strong>
        <button type="button" className="icon-btn" aria-label={t('Следующий месяц')} onClick={() => shiftMonth(1)}><ChevronRight size={18}/></button>
      </div>
      <div role="grid" aria-label={fmt({month: 'long', year: 'numeric'}, view)} className="drp-grid">
        <div role="row" className="drp-week drp-names">{names.map((n, i) => <span key={i} role="columnheader" aria-label={full[i]} className={i > 4 ? 'weekend' : ''}>{n}</span>)}</div>
        {weeks.map((week, w) => <div role="row" className="drp-week" key={w}>{week.map(iso => {
          const out = monthKey(iso) !== monthKey(view), off = (min && iso < min) || (max && iso > max);
          const edge = iso === preview.from || iso === preview.to, mid = inRange(iso, preview.from, preview.to);
          return <button key={iso} type="button" role="gridcell" data-day tabIndex={iso === focus ? 0 : -1} disabled={off} aria-selected={mid}
            aria-label={fmt({weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}, iso)} aria-current={iso === current ? 'date' : undefined}
            className={['drp-day', out && 'out', isWeekend(iso) && 'weekend', mid && 'in-range', edge && 'edge', iso === current && 'today'].filter(Boolean).join(' ')}
            onClick={() => choose(iso)} onMouseEnter={() => anchor && setHover(iso)} onFocus={() => anchor && setHover(iso)}>{Number(iso.slice(8))}</button>;
        })}</div>)}
      </div>
      <p className="drp-hint" role="status">{anchor ? t('Выберите конечную дату') + ': ' + dateText(anchor) + ' →' : t('Выберите начальную и конечную даты')}</p>
    </div>, document.body)}
  </div>;
}
