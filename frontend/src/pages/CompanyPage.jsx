import React, {useEffect, useState} from 'react';
import {api} from '../services/api.js';
import {APP_VERSION, ProjectNotice} from '../components/ui.jsx';
import {ExternalLink, MapPin, Phone, Mail, Warehouse, Truck} from '../components/icons.jsx';
import {company, facts, branches, warehouses, capabilities, sources, checkedAt, sales2022} from '../data/company.js';
import {t, locale} from '../i18n/index.js';

const tabs = [['overview',t('Обзор')],['requisites',t('Реквизиты')],['branches',t('Филиалы')],['warehouses',t('Склады')],['capabilities',t('Возможности')],['regions',t('Регионы 2022')]];
const Link = ({href, children}) => <a className="text-btn" href={href} target="_blank" rel="noreferrer">{children}<ExternalLink size={13}/></a>;

export function CompanyPage(){
  const [tab,setTab] = useState('overview');
  const [org,setOrg] = useState(null), [live,setLive] = useState(null);
  useEffect(()=>{
    const controller = new AbortController();
    api('/settings',{signal:controller.signal,background:true}).then(setOrg).catch(()=>{});
    api('/branches',{signal:controller.signal,background:true}).then(list=>setLive(Array.isArray(list)?list.filter(b=>b.active!==false):null)).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  const pending = <span className="muted">{t('Не указано в системе')}</span>;
  const head = branches[0];
  return <div className="company-page">
    <section className="panel company-hero"><div><span className="eyebrow">{t('ПРОФИЛЬ КОМПАНИИ')}</span><h2>{company.brandName}</h2><p>{company.activity}</p><p className="muted">{company.claim}</p></div><div className="company-contact"><a href={'mailto:'+company.email}><Mail size={16}/>{company.email}</a><a href={'tel:'+company.phone.replaceAll(' ','')}><Phone size={16}/>{company.phone}</a><span>{company.hours}</span></div></section>
    <nav className="company-tabs" aria-label={t('Разделы профиля')}>{tabs.map(([id,label])=><button key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}>{label}</button>)}</nav>
    {tab==='overview'&&<><section className="stats company-facts">{facts.map(f=><article className="stat" key={f.id}><div className="stat-value">{f.value}</div><div className="stat-label">{f.label}</div>{f.note&&<small className="muted">{f.note}</small>}<Link href={f.source}>{t('Источник')}</Link></article>)}</section><section className="panel company-card"><div className="panel-heading"><h2>{t('Контакты и каналы')}</h2><MapPin size={20}/></div><p>{company.legalName}</p><div className="company-links">{company.channels.map(c=><Link key={c.id} href={c.url}>{c.label}</Link>)}</div></section></>}
    {tab==='requisites'&&<div className="company-requisites">
      <section className="panel company-card" aria-labelledby="req-title"><div className="panel-heading"><h2 id="req-title">{t('Реквизиты организации')}</h2></div>
        <dl className="company-dl">
          <dt>{t('Наименование')}</dt><dd>{org?.name||company.legalName}</dd>
          <dt>{t('Валюта учёта')}</dt><dd>{org?.currency||'TJS'}</dd>
          <dt>{t('ИНН')}</dt><dd>{pending}</dd>
          <dt>{t('Юридический адрес')}</dt><dd>{head?`${head.city}, ${head.address}`:pending}</dd>
          <dt>{t('Банковские реквизиты')}</dt><dd>{pending}</dd>
        </dl>
        <p className="muted">{t('ИНН и банковские реквизиты в системе пока не хранятся: их нужно уточнить у компании.')}</p></section>
      <section className="panel company-card" aria-labelledby="mgmt-title"><div className="panel-heading"><h2 id="mgmt-title">{t('Руководство и контакты')}</h2></div>
        <dl className="company-dl">
          <dt>{t('Руководство')}</dt><dd>{pending}</dd>
          <dt>{t('Телефон')}</dt><dd><a href={'tel:'+company.phone.replaceAll(' ','')}>{company.phone}</a></dd>
          <dt>{t('Электронная почта')}</dt><dd><a href={'mailto:'+company.email}>{company.email}</a></dd>
          <dt>{t('Часы работы')}</dt><dd>{company.hours}</dd>
        </dl></section>
      <section className="panel company-card" aria-labelledby="sys-title"><div className="panel-heading"><h2 id="sys-title">{t('О системе')}</h2></div>
        <dl className="company-dl"><dt>{t('Версия системы')}</dt><dd>v{APP_VERSION}</dd><dt>{t('Часовой пояс')}</dt><dd>Asia/Dushanbe (UTC+5)</dd></dl>
        <ProjectNotice/></section>
    </div>}
    {tab==='branches'&&live&&live.length>0&&<section className="panel company-card" aria-labelledby="live-title"><div className="panel-heading"><h2 id="live-title">{t('Филиалы в системе')}</h2></div>
      <ul className="company-branch-list">{live.map(b=>{const info=branches.find(x=>x.city===b.city);return <li key={b.id}><strong>{b.name}</strong><span>{b.city}{info?` · ${info.address}`:''}</span>{info&&<a href={'tel:'+info.phone.replaceAll(' ','')}>{info.phone}</a>}</li>;})}</ul></section>}
    {tab==='branches'&&<section className="directory-grid">{branches.map(b=><article className="panel company-card" key={b.id}><h2>{b.name}: {b.city}</h2><p className="muted">{b.region}</p><p><MapPin size={15}/> {b.address}</p><p><Phone size={15}/> {b.phone}</p>{b.note&&<p className="muted">{b.note}</p>}<Link href={b.source}>{t('Источник')}</Link></article>)}</section>}
    {tab==='warehouses'&&<section className="directory-grid">{warehouses.map(w=><article className="panel company-card" key={w.id}><Warehouse size={22}/><h2>{w.type}</h2><p><strong>{w.size}</strong></p><p className="muted">{w.goods}</p><Link href={w.source}>{t('Источник')}</Link></article>)}</section>}
    {tab==='capabilities'&&<section className="directory-grid">{capabilities.map(c=><article className="panel company-card" key={c.id}><Truck size={22}/><h2>{c.title}</h2><ul>{c.items.map(item=><li key={item}>{item}</li>)}</ul><Link href={c.source}>{t('Источник')}</Link></article>)}</section>}
    {tab==='regions'&&<section className="panel fz-regions" aria-labelledby="regions-title"><div className="panel-heading"><div><h2 id="regions-title">{t('Доли продаж по регионам, 2022 год')}</h2><p className="muted">{t('Исторические данные из презентации компании. Не отражают текущие продажи и не рассчитываются системой.')}</p></div></div>
      <ol className="fz-region-bars">{sales2022.regions.map(r=><li key={r.id}><span className="fz-region-name">{r.name}</span><span className="fz-region-track" aria-hidden="true"><span style={{width:r.share+'%'}}/></span><strong>{r.share.toLocaleString(locale,{minimumFractionDigits:2})} %</strong></li>)}</ol>
      <p className="muted fz-region-source">{t('Источник:')} {sales2022.source}</p></section>}
    <section className="panel company-sources"><div className="panel-heading"><h2>{t('Источники исследования')}</h2><span className="muted">{t('Проверено')} {checkedAt}</span></div><div className="source-list">{sources.map(source=><Link key={source} href={source}>{source.replace(/^https?:\/\//,'')}</Link>)}</div></section>
  </div>;
}
