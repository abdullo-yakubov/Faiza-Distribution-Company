import React,{useEffect,useState} from 'react';
import {BalanceChart,CashflowChart,ExpenseDonut,FlowWaterfall,RankingBars,Sparkline} from '../components/DashboardCharts.jsx';
import {Wallet,ArrowDownLeft,ArrowUpRight,ChartNoAxesCombined,HandCoins} from '../components/icons.jsx';
import {routeHash} from '../utils/route.js';
import {api} from '../services/api.js';
import {dateText} from '../utils/format.js';
import {t} from '../i18n/index.js';
import {StatusBadge} from '../components/StatusBadge.jsx';
import {TileStrip,operationTiles} from '../components/RoleDashboard.jsx';

const money=(value,c='TJS')=>{
  const raw=String(value??0),negative=raw.startsWith('-'),[whole='0',fraction='']=raw.replace(/^-/, '').split('.');
  const grouped=whole.replace(/\B(?=(\d{3})+(?!\d))/g,'\u202f');
  return `${negative?'-':''}${grouped},${(fraction+'00').slice(0,2)} ${c}`;
};
const exceeds=(left,right)=>{
  const cents=value=>{
    const raw=String(value??0),negative=raw.startsWith('-'),[whole='0',fraction='']=raw.replace(/^-/, '').split('.');
    return (negative?-1n:1n)*(BigInt(whole||'0')*100n+BigInt((fraction+'00').slice(0,2)));
  };
  return cents(left)>cents(right);
};
const iso=value=>{
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Dushanbe',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value)).map(x=>[x.type,x.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const debtStatusText={open:t('Открыта'),partially_paid:t('Частично оплачена'),paid:t('Оплачена')};
const presets={
  today:()=>({from:iso(Date.now()),to:iso(Date.now())}),
  yesterday:()=>({from:iso(Date.now()-86400000),to:iso(Date.now()-86400000)}),
  week:()=>({from:iso(Date.now()-6*86400000),to:iso(Date.now())}),
  month30:()=>({from:iso(Date.now()-29*86400000),to:iso(Date.now())}),
  month:()=>({from:iso(Date.now()).slice(0,8)+'01',to:iso(Date.now())})
};
// Предыдущий период той же длины: сравнение «к прошлому периоду» без выдуманных базовых значений.
const dayMs=86400000;
const previousRange=(from,to)=>{const a=Date.parse(from+'T00:00:00Z'),b=Date.parse(to+'T00:00:00Z'),len=Math.round((b-a)/dayMs)+1;return {from:new Date(a-len*dayMs).toISOString().slice(0,10),to:new Date(a-dayMs).toISOString().slice(0,10)};};
function Delta({now,before,invert=false}){
  const a=Number(now),b=Number(before);
  if(before==null||!Number.isFinite(a)||!Number.isFinite(b))return null;
  if(b===0)return <small className="fz-delta neutral">{a===0?t('без изменений'):t('нет данных за прошлый период')}</small>;
  const change=(a-b)/Math.abs(b)*100,good=invert?change<0:change>0;
  return <small className={'fz-delta '+(Math.abs(change)<0.05?'neutral':good?'up':'down')} title={t('К предыдущему периоду той же длины')}>{change>0?'▲':change<0?'▼':'•'} {Math.abs(change).toLocaleString('ru-RU',{maximumFractionDigits:1})}%</small>;
}
function Loading(){return <div className="v5-skeleton" role="status" aria-label={t('Загрузка')}><i/><i/><i/></div>}

export function DashboardPage({onDocument,currency='TJS',boxes=[],categories=[],parties=[],roles=[],onGo}){
  const [result,setResult]=useState(null),[previous,setPrevious]=useState(null),[signals,setSignals]=useState(null);
  const [reduceMotion,setReduceMotion]=useState(()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false);
  const [f,setF]=useState({from:presets.month30().from,to:presets.month30().to,branchId:'',cashboxId:'',categoryId:'',counterpartyId:''});
  const query=new URLSearchParams(Object.entries(f).filter(([,value])=>value)).toString();
  const current=result?.query===query?result:null;
  const d=current?.data??{};
  const p=previous?.query===query?previous.data:null;
  const ai=signals?.query===query?signals:null;
  const aiOrder={critical:0,high:0,warning:1,medium:1};
  const aiTop=(ai?.data?.insights||[]).filter(x=>x.severity in aiOrder).sort((a,b)=>aiOrder[a.severity]-aiOrder[b.severity]).slice(0,3);
  useEffect(()=>{
    const preference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if(!preference)return;
    const update=()=>setReduceMotion(preference.matches);
    preference.addEventListener?.('change',update);
    return()=>preference.removeEventListener?.('change',update);
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    api('/dashboard?'+query,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResult({query,data});})
      .catch(error=>{if(!controller.signal.aborted)setResult({query,error:error.message});});
    const prior=new URLSearchParams(query);const range=previousRange(f.from,f.to);prior.set('from',range.from);prior.set('to',range.to);
    api('/dashboard?'+prior,{signal:controller.signal,background:true}).then(data=>{if(!controller.signal.aborted)setPrevious({query,data});}).catch(()=>{if(!controller.signal.aborted)setPrevious({query,data:null});});
    const scope=new URLSearchParams({from:f.from,to:f.to});if(f.branchId)scope.set('branchId',f.branchId);if(f.cashboxId)scope.set('cashboxId',f.cashboxId);
    api('/analytics/finance?'+scope,{signal:controller.signal,background:true}).then(data=>{if(!controller.signal.aborted)setSignals({query,data});}).catch(error=>{if(!controller.signal.aborted)setSignals({query,error:error.message});});
    return()=>controller.abort();
  },[query]);
  const series=(d.cashflow||[]).map(x=>({income:Number(x.income),expense:Number(x.expense),net:Number(x.net)}));
  const expenses = (d.categories || []).filter(item => item.type === 'expense');
  const trend=(d.balanceTrend||[]).map(x=>({balance:Number(x.balance)}));
  const periods=[
    [t('Сегодня'),'todayIncome','todayExpense'],
    [t('7 дней'),'weekIncome','weekExpense'],
    [t('Месяц'),'monthIncome','monthExpense']
  ];
  const overdue=Boolean(d.canViewDebts)&&exceeds(d.overdue??0,0);
  const facts=[
    [t('Операции'),d.operationCount],
    [t('Активные кассы'),d.activeCashboxes],
    [t('Открытые смены'),d.openShifts?.length||0],
    [t('Переводы'),money(d.transfers,currency)]
  ];
  const boxName=id=>d.balances?.find(b=>b.id===id)?.name||t('Касса');
  return <section className="v5-page dashboard-view">
    <div className="v5-toolbar dashboard-filters">
      <div className="quick-periods">
        {[['today',t('Сегодня')],['yesterday',t('Вчера')],['week',t('7 дней')],['month30',t('30 дней')],['month',t('Месяц')]].map(([id,label])=><button key={id} type="button" aria-pressed={f.from===presets[id]().from && f.to===presets[id]().to} onClick={()=>setF({...f,...presets[id]()})}>{label}</button>)}
      </div>
      <label>{t('С')} <input type="date" max={f.to} value={f.from} onChange={e=>setF({...f,from:e.target.value})}/></label>
      <label>{t('По')} <input type="date" min={f.from} value={f.to} onChange={e=>setF({...f,to:e.target.value})}/></label>
      <select aria-label={t('Филиал')} value={f.branchId} onChange={e=>setF({...f,branchId:e.target.value,cashboxId:''})}><option value="">{t('Все филиалы')}</option>{[...new Map(boxes.map(x=>[x.branchId,x])).values()].map(x=><option key={x.branchId} value={x.branchId}>{x.branch}</option>)}</select>
      <select aria-label={t('Касса')} value={f.cashboxId} onChange={e=>setF({...f,cashboxId:e.target.value})}><option value="">{t('Все кассы')}</option>{boxes.filter(x=>!f.branchId||String(x.branchId)===f.branchId).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <details className="dashboard-extra"><summary>{t('Дополнительные фильтры')}{f.categoryId||f.counterpartyId?(' '+t('· активны')):''}</summary>
      <select aria-label={t('Категория')} value={f.categoryId} onChange={e=>setF({...f,categoryId:e.target.value})}><option value="">{t('Все категории')}</option>{categories.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <select aria-label={t('Контрагент')} value={f.counterpartyId} onChange={e=>setF({...f,counterpartyId:e.target.value})}><option value="">{t('Все контрагенты')}</option>{parties.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </details>
    </div>
    {current?.error?<div className="error" role="alert">{current.error}</div>:!current?<Loading/>:<>
    <section className="fz-kpis" aria-label={t('Остаток')}>
      <article className="fz-kpi fz-kpi-hero">
        <header><span>{t('Остаток на')} {dateText(d.period?.to||f.to)}</span><i aria-hidden="true"><Wallet size={20}/></i></header>
        <strong>{money(d.totalBalance,currency)}</strong>
        <Sparkline data={trend} dataKey="balance" color="var(--gold)" motion={!reduceMotion}/>
        <dl className="balance-facts">{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </article>
      <article className="fz-kpi income">
        <header><span>{t('Приход')}</span><i aria-hidden="true"><ArrowDownLeft size={18}/></i></header>
        <strong>{money(d.income,currency)}</strong><Delta now={d.income} before={p?.income}/>
        <Sparkline data={series} dataKey="income" color="var(--income)" motion={!reduceMotion}/>
      </article>
      <article className="fz-kpi expense">
        <header><span>{t('Расход')}</span><i aria-hidden="true"><ArrowUpRight size={18}/></i></header>
        <strong>{money(d.expense,currency)}</strong><Delta now={d.expense} before={p?.expense} invert/>
        <Sparkline data={series} dataKey="expense" color="var(--expense)" motion={!reduceMotion}/>
      </article>
      <article className="fz-kpi net">
        <header><span>{t('Чистый поток')}</span><i aria-hidden="true"><ChartNoAxesCombined size={18}/></i></header>
        <strong>{money(d.net,currency)}</strong><Delta now={d.net} before={p?.net}/>
        <Sparkline data={series} dataKey="net" color="var(--chart-1)" motion={!reduceMotion}/>
      </article>
      {d.canViewDebts&&<article className={'fz-kpi debt'+(overdue?' flow-overdue':'')}>
        <header><span>{t('Просроченный долг')}</span><i aria-hidden="true"><HandCoins size={18}/></i></header>
        <strong>{money(d.overdue,currency)}</strong>
        <a className="text-btn" href="#/debts">{t('Задолженности')}</a>
      </article>}
    </section>
    <p className="muted dashboard-note">{t('Приход и расход не включают межкассовые переводы. Переводы показаны отдельным показателем. Суммы одной валюты учёта.')}</p>
    <div className="fz-grid fz-grid-2">
    <section className="panel fz-ai-summary" aria-labelledby="dashboard-ai-title">
      <div className="panel-heading"><div><h2 id="dashboard-ai-title">{t('AI-сигналы за период')}</h2><p>{t('Статистические отклонения по проведённым документам. Повод проверить, а не вывод.')}</p></div><a className="text-btn" href="#/insights">{t('Вся аналитика')}</a></div>
      {!ai?<Loading/>:ai.error?<p className="muted">{t('Аналитика временно недоступна:')} {ai.error}</p>:aiTop.length?<ul className="fz-ai-list">{aiTop.map(x=><li key={x.code+x.title} className={'fz-ai-'+x.severity}><strong>{t(x.title)}</strong><span>{t(x.explanation)}</span></li>)}</ul>:<p className="muted">{t('Отклонений, требующих проверки, не найдено.')}</p>}
    </section>
    <section className="panel dashboard-attention" aria-labelledby="dashboard-attention-title">
      <h2 id="dashboard-attention-title">{t('Требует внимания')}</h2>
      {d.warnings?.length?<ul>{d.warnings.map((item,index)=><li key={item.code+':'+index}>{item.message}{item.amount!=null&&<strong>{money(item.amount,currency)}</strong>} {item.cashboxId && <a href={routeHash({page:"operations",box:item.cashboxId,from:f.from,to:f.to,status:"posted"})}>{t('Документы кассы')}</a>}{['shift_discrepancy','stale_shift'].includes(item.code) && <a href="#/shifts">{t('Кассовые смены')}</a>}{item.code==="backup_failed" && <a href="#/backups">{t('Резервные копии')}</a>}{item.code==="overdue_debt" && <a href="#/debts">{t('Задолженности')}</a>}</li>)}</ul>:<p className="muted">{t('В выбранных кассах и периоде отклонений не обнаружено.')}</p>}
    </section>
    </div>
    <section aria-labelledby="dashboard-operations-title">
      <div className="fz-section-head"><h2 id="dashboard-operations-title">{t('Продажи, склад и доставка')}</h2><p className="muted">{t('Состояние на сейчас по всем доступным вам филиалам. Фильтры периода на эти числа не влияют.')}</p></div>
      <TileStrip wanted={operationTiles} roles={roles} onGo={onGo} label={t('Продажи, склад и доставка')}/>
    </section>
    <BalanceChart rows={d.balanceTrend||[]} currency={currency} motion={!reduceMotion}/>
    <div className="fz-grid fz-grid-wide">
      <CashflowChart rows={d.cashflow||[]} currency={currency} motion={!reduceMotion}/>
      <ExpenseDonut expenses={expenses} total={d.expense} currency={currency} motion={!reduceMotion}/>
    </div>
    <div className="fz-grid fz-grid-wide">
      <FlowWaterfall income={d.income??'0'} expenses={expenses} net={d.net??'0'} currency={currency} motion={!reduceMotion}/>
      <RankingBars title={t('Остатки по филиалам')} note={t('От большего к меньшему')} currency={currency} rows={[...(d.branches||[])].sort((x,y)=>Number(y.balance)-Number(x.balance)).map(x=>({key:x.id,name:x.name,amount:x.balance}))}/>
    </div>
    {d.canViewDebts&&<RankingBars title={t('Задолженности')} note={t('Непогашенные суммы: кто должен компании и кому должна компания')} currency={currency} rows={(d.debts||[]).map(x=>({key:x.direction,name:x.direction==='receivable'?t('К получению'):t('К оплате'),amount:x.total,color:x.direction==='receivable'?'var(--income)':'var(--expense)'}))}>
      <dl className="summary-list">{(d.debtStatuses||[]).map(x=><div key={x.status}><dt>{debtStatusText[x.status]||x.status} ({x.count})</dt><dd>{money(x.total,currency)}</dd></div>)}</dl>
    </RankingBars>}
    <section className="panel"><div className="panel-heading"><h2>{t('Приход и расход за периоды')}</h2></div><div className="table-scroll"><table className="compact-table"><thead><tr><th><span className="sr-only">{t('Приход и расход за периоды')}</span></th><th className="numeric">{t('Приход')}</th><th className="numeric">{t('Расход')}</th></tr></thead><tbody>{periods.map(([label,income,expense])=><tr key={label}><td>{label}</td><td className="numeric amount income">+ {money(d.periodTotals?.[income],currency)}</td><td className="numeric amount">− {money(d.periodTotals?.[expense],currency)}</td></tr>)}</tbody></table></div></section>
    <section className="panel"><div className="panel-heading"><h2>{t('Сравнение касс и филиалов')}</h2></div><div className="table-scroll"><table className="compact-table"><thead><tr><th>{t('Касса')}</th><th>{t('Филиал')}</th><th className="numeric">{t('Остаток')}</th></tr></thead><tbody>{(d.balances||[]).map(x=><tr key={x.id}><td><strong>{x.name}</strong>{x.limit!=null&&exceeds(x.balance,x.limit)&&<span className="badge draft">{t('Лимит превышен')}</span>}</td><td>{x.branch}</td><td className="numeric amount">{money(x.balance,currency)}</td></tr>)}</tbody></table></div></section>
    <section className="panel fz-latest"><div className="panel-heading"><h2>{t('Последние операции')}</h2></div>{d.latestOperations?.length?<div className="table-scroll"><table><thead><tr><th>{t('Документ и дата')}</th><th>{t('Тип и основание')}</th><th>{t('Касса')}</th><th>{t('Состояние')}</th><th className="numeric">{t('Сумма,')} {currency}</th></tr></thead><tbody>{d.latestOperations.map(x=><tr key={x.id}>
      <td><button className="document-btn" type="button" aria-label={t('Открыть документ №')+' '+x.id} onClick={()=>onDocument(x)}>№ {x.id}</button><small>{dateText(x.date)}</small></td>
      <td><strong className={'direction '+x.type}>{x.transfer?t('Перевод'):x.type==='income'?t('Приход'):t('Расход')}</strong><div className="operation-description">{x.description}</div></td>
      <td>{boxName(x.cashboxId)}</td>
      <td><StatusBadge status={x.status==='posted'?'posted':'draft'} label={x.status==='posted'?t('Проведена'):t('Черновик')}/></td>
      <td className={'numeric amount '+x.type}>{x.type==='income'?'+':'−'} {money(x.amount,'').trim()}</td>
    </tr>)}</tbody></table></div>:<p className="empty">{t('Операций пока нет.')}</p>}</section>
    </>}
  </section>;
}
