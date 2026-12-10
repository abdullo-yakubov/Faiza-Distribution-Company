import React from 'react';
import {ResponsiveContainer,AreaChart,Area,BarChart,Bar,PieChart,Pie,Cell,XAxis,YAxis,Tooltip,CartesianGrid,Legend} from 'recharts';
import {money, dateText, sumAmounts} from '../utils/format.js';
import {t} from '../i18n/index.js';

// Графики панели показателей. Числа из Number() задают только геометрию; все подписи с суммами
// строятся из исходных строк сервера, чтобы деньги не проходили через двоичную арифметику.
const amount=(value,currency)=>money(value)+' '+currency;
const shortDate=value=>dateText(value).slice(0,5);
const shortAmount=value=>Math.abs(value)>=1000?(value/1000).toLocaleString('ru-RU',{maximumFractionDigits:1})+' '+t('тыс.'):value;
const axis={fontSize:12,fill:'var(--muted)'};
const tooltipStyle={background:'var(--panel)',color:'var(--text)',border:'1px solid var(--border)',borderRadius:10,boxShadow:'var(--fz-lift)'};
const palette=['var(--chart-1)','var(--chart-2)','var(--chart-3)','var(--chart-4)','var(--chart-5)','var(--chart-6)'];
const initial={width:320,height:240};

function Frame({title,note,action,className='',children}){
  return <section className={'panel fz-card '+className}>
    <div className="panel-heading"><div><h2>{title}</h2>{note&&<p>{note}</p>}</div>{action}</div>
    {children}
  </section>;
}
const Nothing=()=><p className="empty">{t('Нет данных за выбранный период.')}</p>;

export function Sparkline({data,dataKey,color,motion}){
  if(data.length<2)return null;
  return <div className="fz-spark" aria-hidden="true"><ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width:160,height:36}}>
    <AreaChart data={data} margin={{top:2,right:0,bottom:0,left:0}}>
      <YAxis hide domain={['dataMin','dataMax']}/>
      <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={1.75} fill={color} fillOpacity={0.12} dot={false} isAnimationActive={motion} animationDuration={450}/>
    </AreaChart>
  </ResponsiveContainer></div>;
}

export function BalanceChart({rows,currency,motion}){
  const data=rows.map(x=>({date:x.date,balance:Number(x.balance),exact:x.balance}));
  return <Frame className="chart-panel" title={t('Динамика денежного остатка')} note={t('По выбранным доступным кассам, с учётом переводов')}>
    {data.length?<div className="chart"><ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={initial}>
      <AreaChart data={data} margin={{top:8,right:16,bottom:0,left:4}}>
        <defs><linearGradient id="fz-balance-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.32}/><stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02}/></linearGradient></defs>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4"/>
        <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={24} tick={axis} tickLine={false} axisLine={{stroke:'var(--border)'}}/>
        <YAxis width={68} tickFormatter={shortAmount} tick={axis} tickLine={false} axisLine={false}/>
        <Tooltip labelFormatter={dateText} contentStyle={tooltipStyle} formatter={(_,__,item)=>amount(item.payload.exact,currency)}/>
        <Area type="stepAfter" dataKey="balance" name={t('Остаток')} stroke="var(--chart-1)" strokeWidth={2.25} fill="url(#fz-balance-fill)" dot={false} isAnimationActive={motion} animationDuration={500}/>
      </AreaChart>
    </ResponsiveContainer></div>:<Nothing/>}
  </Frame>;
}

function exportFlow(rows,currency){
  const header=[t('Дата'),t('Приход'),t('Расход'),t('Чистый поток'),t('Валюта')];
  const lines=[header,...rows.map(x=>[x.date,x.income,x.expense,x.net,currency])].map(cells=>cells.join(';'));
  const url=URL.createObjectURL(new Blob(['﻿'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='faiza-cashflow.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function CashflowChart({rows,currency,motion}){
  const data=rows.map(x=>({date:x.date,income:Number(x.income),expense:Number(x.expense),exact:x}));
  return <Frame className="chart-panel" title={t('Приход и расход по дням')} note={t('Внешний оборот без межкассовых переводов')}
    action={rows.length?<button type="button" className="text-btn" onClick={()=>exportFlow(rows,currency)}>{t('Скачать CSV')}</button>:null}>
    {data.length?<div className="chart"><ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={initial}>
      <BarChart data={data} margin={{top:8,right:8,bottom:0,left:4}} barGap={2}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4"/>
        <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={24} tick={axis} tickLine={false} axisLine={{stroke:'var(--border)'}}/>
        <YAxis width={68} tickFormatter={shortAmount} tick={axis} tickLine={false} axisLine={false}/>
        <Tooltip cursor={{fill:'var(--border)',fillOpacity:0.35}} labelFormatter={dateText} contentStyle={tooltipStyle} formatter={(_,__,item)=>amount(item.payload.exact[item.dataKey],currency)}/>
        <Legend iconType="circle" formatter={name=><span className="legend-text">{name}</span>}/>
        <Bar dataKey="income" name={t('Приход')} fill="var(--income)" radius={[4,4,0,0]} maxBarSize={14} isAnimationActive={motion} animationDuration={450}/>
        <Bar dataKey="expense" name={t('Расход')} fill="var(--expense)" radius={[4,4,0,0]} maxBarSize={14} isAnimationActive={motion} animationDuration={450}/>
      </BarChart>
    </ResponsiveContainer></div>:<Nothing/>}
  </Frame>;
}

// Пять крупнейших статей и «остальные» одной суммой.
function topExpenses(expenses){
  const sorted=[...expenses].sort((a,b)=>Number(b.amount)-Number(a.amount));
  if(sorted.length<=6)return sorted;
  return [...sorted.slice(0,5),{name:t('Остальные статьи'),amount:sumAmounts(sorted.slice(5).map(x=>x.amount))}];
}

export function ExpenseDonut({expenses,total,currency,motion}){
  const data=topExpenses(expenses).map(x=>({name:x.name,value:Number(x.amount),exact:x.amount}));
  const share=value=>Number(total)>0?(100*value/Number(total)).toLocaleString('ru-RU',{maximumFractionDigits:1})+'%':'—';
  return <Frame title={t('Расход по категориям')} note={t('Доли статей в расходах периода')}>
    {data.length?<div className="fz-donut">
      <div className="fz-donut-chart" aria-hidden="true"><ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width:200,height:200}}>
        <PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="96%" paddingAngle={2} stroke="none" isAnimationActive={motion} animationDuration={500}>
          {data.map((x,i)=><Cell key={x.name} fill={palette[i%palette.length]}/>)}
        </Pie><Tooltip contentStyle={tooltipStyle} formatter={(_,__,item)=>amount(item.payload.exact,currency)}/></PieChart>
      </ResponsiveContainer><div className="fz-donut-total"><small>{t('Всего расходов')}</small><strong>{money(total)}</strong><small>{currency}</small></div></div>
      <ul className="fz-legend">{data.map((x,i)=><li key={x.name}><i style={{background:palette[i%palette.length]}}/><span>{x.name}</span><em>{share(x.value)}</em><strong>{money(x.exact)}</strong></li>)}</ul>
    </div>:<p className="empty">{t('Нет расходов.')}</p>}
  </Frame>;
}

// Каскад: приход → минус статьи расходов → чистый поток.
export function FlowWaterfall({income,expenses,net,currency,motion}){
  let level=Number(income);
  const data=[{name:t('Приход'),range:[0,level],exact:income,kind:'in'}];
  for(const x of topExpenses(expenses)){
    const next=level-Number(x.amount);
    data.push({name:x.name,range:[next,level],exact:'-'+x.amount,kind:'out'});
    level=next;
  }
  data.push({name:t('Чистый поток'),range:[Math.min(0,Number(net)),Math.max(0,Number(net))],exact:net,kind:'net'});
  const fill={in:'var(--income)',out:'var(--expense)',net:'var(--chart-1)'};
  const empty=Number(income)===0&&!expenses.length;
  return <Frame className="chart-panel" title={t('От прихода к чистому потоку')} note={t('Каждая статья расходов уменьшает приход периода')}>
    {empty?<Nothing/>:<div className="chart"><ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={initial}>
      <BarChart data={data} margin={{top:8,right:8,bottom:0,left:4}}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4"/>
        <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={{stroke:'var(--border)'}} tickFormatter={name=>name.length>9?name.slice(0,8)+'…':name} interval={0} angle={-30} textAnchor="end" height={56}/>
        <YAxis width={68} tickFormatter={shortAmount} tick={axis} tickLine={false} axisLine={false}/>
        <Tooltip cursor={{fill:'var(--border)',fillOpacity:0.35}} contentStyle={tooltipStyle} formatter={(_,__,item)=>[amount(item.payload.exact,currency),item.payload.name]}/>
        <Bar dataKey="range" radius={4} maxBarSize={48} isAnimationActive={motion} animationDuration={500}>{data.map(x=><Cell key={x.name} fill={fill[x.kind]}/>)}</Bar>
      </BarChart>
    </ResponsiveContainer></div>}
  </Frame>;
}

// Горизонтальный рейтинг: текст и сумма видны без наведения, полоса лишь показывает соотношение.
export function RankingBars({title,note,rows,currency,children}){
  const max=Math.max(0,...rows.map(x=>Math.abs(Number(x.amount))));
  return <Frame title={title} note={note}>
    {rows.length?<ol className="fz-rank">{rows.map((x,i)=><li key={x.key}>
      <div><span>{x.name}</span><strong>{amount(x.amount,currency)}</strong></div>
      <div className="fz-rank-track" aria-hidden="true"><i style={{width:(max?100*Math.abs(Number(x.amount))/max:0)+'%',background:x.color||palette[i%palette.length]}}/></div>
    </li>)}</ol>:<Nothing/>}
    {children}
  </Frame>;
}
