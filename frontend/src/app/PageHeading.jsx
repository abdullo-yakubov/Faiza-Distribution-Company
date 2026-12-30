import React from 'react';
import {Plus, ArrowUpRight} from '../components/icons.jsx';
import {OverviewHero, PagePhoto} from '../components/Hero.jsx';
import {titles} from '../components/Shell.jsx';
import {subtitles} from './pageTable.jsx';
import {t} from '../i18n/index.js';

// Один заголовок и не более одной главной кнопки на страницу.
export function PageHeading({route, statusPage, view, classicOverview, ready, user, box, can, busy, writable, onStart, onAdd, go}) {
  const money = can.writeDocuments && <>
    <button className="button secondary" disabled={busy || !writable} onClick={() => onStart('expense')}><ArrowUpRight size={18}/>{t('Новый расход')}</button>
    <button className="button primary" disabled={busy || !writable} onClick={() => onStart('income')}><Plus size={18}/>{t('Новый приход')}</button></>;
  const overview = !statusPage && route.page === 'overview';
  const toAnalytics = <button type="button" className="text-btn" onClick={() => go('overview', {tab: 'analytics'})}>{t('Аналитика кассы')}</button>;
  if (overview && classicOverview) return <>
    {view !== 'analytics' && <div className="start-switch"><button type="button" className="text-btn" onClick={() => go('overview')}>{t('Стартовый экран')}</button></div>}
    <OverviewHero user={user} box={box}>{money}</OverviewHero></>;
  // Стартовый экран бухгалтера выводит свой заголовок сам.
  if (overview && view === 'accountant' && ready) return <div className="start-switch">{toAnalytics}</div>;
  const cashier = overview && view === 'cashier';
  const title = route.page === 'notfound' ? t('Страница не найдена') : cashier ? t('Моя касса') : titles[route.page];
  const adds = ['cashboxes', 'categories', 'counterparties', 'users'].includes(route.page) && (can.admin || can.accountant && ['categories', 'counterparties'].includes(route.page));
  return <div className={'page-heading' + (route.page === 'representatives' ? ' with-photo' : '')}>
    <div><h1 id="main-title" tabIndex={-1}>{title}</h1>{!statusPage && <p>{cashier ? t('Остаток, смена и документы за сегодня.') : subtitles[route.page]}</p>}</div>
    <PagePhoto page={statusPage ? '' : route.page}/>
    <div className="heading-actions">
      {cashier && toAnalytics}
      {!statusPage && route.page === 'operations' && money}
      {!statusPage && adds && <button className="button primary" disabled={busy || !ready} onClick={onAdd}><Plus size={18}/>{route.page === 'users' ? t('Добавить сотрудника') : route.page === 'cashboxes' ? t('Добавить кассу') : t('Добавить')}</button>}
    </div>
  </div>;
}
