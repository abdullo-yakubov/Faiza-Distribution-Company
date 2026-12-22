import React, {useState} from 'react';
import {Module, Panel, Resource, KpiGrid, KpiCard, DataTable, Status} from '../../components/kit.jsx';
import {Select} from '../../components/PageParts.jsx';
import {StatusBadge} from '../../components/StatusBadge.jsx';
import {dateText, roleLabels, today} from '../../utils/format.js';
import {t} from '../../i18n/index.js';

const kinds = {
  sales_order: [t('Заказ клиента'), 'sales'],
  purchase_order: [t('Заказ поставщику'), 'purchases'],
  trip: [t('Рейс доставки'), 'logistics'],
  purchase_request: [t('Заявка на закупку'), 'requests'],
};

// Дни просрочки считаются по календарю Душанбе: срок сегодня ещё не нарушен.
function daysOverdue(deadline, now = today()) {
  if (!deadline) return 0;
  const days = Math.round((Date.parse(now + 'T00:00:00Z') - Date.parse(String(deadline).slice(0, 10) + 'T00:00:00Z')) / 86400000);
  return days > 0 ? days : 0;
}

function Board({data, go, canOpen}) {
  const [kind, setKind] = useState('');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const now = today();
  const items = data.items.map(x => ({...x, lateDays: x.overdue ? daysOverdue(x.deadline, now) : 0}));
  // Просроченные документы идут первыми, самые давние сверху; остальные — по ближайшему сроку.
  const rows = items.filter(x => (!kind || x.kind === kind) && (!onlyOverdue || x.overdue))
    .sort((a, b) => (b.overdue - a.overdue) || (b.lateDays - a.lateDays) || String(a.deadline || '9').localeCompare(String(b.deadline || '9')));
  const longest = items.reduce((max, x) => Math.max(max, x.lateDays), 0);
  const byKind = Object.keys(kinds).map(k => {
    const list = items.filter(x => x.kind === k);
    return {k, total: list.length, overdue: list.filter(x => x.overdue).length};
  }).filter(x => x.total);
  const pick = k => { setKind(kind === k ? '' : k); };
  return <>
    <KpiGrid label={t('Сводка процессов')}>
      <KpiCard label={t('Документов в работе')} value={items.length} onClick={kind || onlyOverdue ? () => { setKind(''); setOnlyOverdue(false); } : undefined} actionLabel={t('Показать все')}/>
      <KpiCard label={t('С нарушением срока')} value={data.exceptions} tone={data.exceptions ? 'danger' : 'success'} hint={longest ? `${t('Самая долгая просрочка')}: ${longest} ${t('дн.')}` : t('Нет просроченных документов')} onClick={data.exceptions ? () => setOnlyOverdue(true) : undefined} actionLabel={t('Только просроченные')}/>
      {byKind.map(x => <KpiCard key={x.k} label={kinds[x.k][0]} value={x.total} tone={x.overdue ? 'warning' : undefined} hint={`${t('Просрочено:')} ${x.overdue}`}onClick={() => pick(x.k)} actionLabel={t('Показать')}/>)}
    </KpiGrid>
    <Panel title={t('Документы, ожидающие следующего шага')}>
      <div className="fz-toolbar">
        <Select label={t('Тип документа')} value={kind} onChange={setKind} placeholder={t('Все типы')} required={false} options={Object.entries(kinds).map(([k, [name]]) => [k, name])}/>
        <label className="checkbox"><input type="checkbox" checked={onlyOverdue} onChange={e => setOnlyOverdue(e.target.checked)}/> {t('Только просроченные')}</label>
      </div>
      <DataTable caption={t('Документы, ожидающие следующего шага')} rows={rows} rowKey={r => r.kind + r.id} empty={t('Таких документов нет.')} columns={[
        {key: 'kind', title: t('Тип документа'), render: r => kinds[r.kind]?.[0] || r.kind},
        {key: 'number', title: t('Номер'), render: r => {
          const page = kinds[r.kind]?.[1];
          return page && canOpen(page) ? <button type="button" className="text-btn" onClick={() => go(page)}><span className="fz-nowrap">{r.number}</span></button> : <span className="fz-nowrap">{r.number}</span>;
        }},
        {key: 'title', title: t('Описание')},
        {key: 'status', title: t('Статус'), render: r => <Status status={r.status}/>},
        {key: 'responsibleRole', title: t('Кто отвечает'), render: r => roleLabels[r.responsibleRole] || r.responsibleRole},
        {key: 'deadline', title: t('Срок'), render: r => <span className="fz-deadline"><span className="fz-nowrap">{dateText(r.deadline)}</span>{r.overdue && <StatusBadge status="overdue"/>}{r.lateDays > 0 && <small>{r.lateDays} {t('дн. просрочки')}</small>}</span>},
      ]}/>
    </Panel>
  </>;
}

export default function Processes(props) {
  return <Module><Resource source="/processes">{data => <Board data={data} {...props}/>}</Resource></Module>;
}
