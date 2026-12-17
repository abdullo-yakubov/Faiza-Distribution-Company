import React, {useState} from 'react';
import {Module, Panel, Resource, KpiGrid, KpiCard, DataTable, Status} from '../../components/kit.jsx';
import {Select} from '../../components/PageParts.jsx';
import {StatusBadge} from '../../components/StatusBadge.jsx';
import {dateText, roleLabels} from '../../utils/format.js';
import {t} from '../../i18n/index.js';

const kinds = {
  sales_order: [t('Заказ клиента'), 'sales'],
  purchase_order: [t('Заказ поставщику'), 'purchases'],
  trip: [t('Рейс доставки'), 'logistics'],
  purchase_request: [t('Заявка на закупку'), 'requests'],
};

function Board({data, go, canOpen}) {
  const [kind, setKind] = useState('');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const rows = data.items.filter(x => (!kind || x.kind === kind) && (!onlyOverdue || x.overdue));
  return <>
    <KpiGrid label={t('Сводка процессов')}>
      <KpiCard label={t('Документов в работе')} value={data.items.length}/>
      <KpiCard label={t('С нарушением срока')} value={data.exceptions} tone={data.exceptions ? 'danger' : 'success'}/>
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
          return page && canOpen(page) ? <button type="button" className="text-btn" onClick={() => go(page)}>{r.number}</button> : r.number;
        }},
        {key: 'title', title: t('Описание')},
        {key: 'status', title: t('Статус'), render: r => <Status status={r.status}/>},
        {key: 'responsibleRole', title: t('Кто отвечает'), render: r => roleLabels[r.responsibleRole] || r.responsibleRole},
        {key: 'deadline', title: t('Срок'), render: r => <>{dateText(r.deadline)} {r.overdue && <StatusBadge status="overdue"/>}</>},
      ]}/>
    </Panel>
  </>;
}

export default function Processes(props) {
  return <Module><Resource source="/processes">{data => <Board data={data} {...props}/>}</Resource></Module>;
}
