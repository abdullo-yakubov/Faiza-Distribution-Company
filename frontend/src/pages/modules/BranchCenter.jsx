import React from 'react';
import {Module, Resource, ExpandableCard, Status} from '../../components/kit.jsx';
import {Empty} from '../../components/ui.jsx';
import {money, dateText} from '../../utils/format.js';
import {t} from '../../i18n/index.js';

export default function BranchCenter({go, canOpen}) {
  return <Module>
    <Resource source="/command-center/branches">{data => <>
      <p className="muted">{t('Период:')} {dateText(data.from)} — {dateText(data.to)}</p>
      {canOpen('branches') && <div className="fz-toolbar"><button type="button" className="button secondary" onClick={() => go('branches')}>{t('Справочник филиалов')}</button></div>}
      {!data.items.length && <Empty text={t('Вам не назначен ни один филиал.')}/>}
      <div className="fz-columns">
        {data.items.map((b, index) => <ExpandableCard key={b.id} defaultOpen={index === 0} title={b.name} summary={`${b.city || '—'} · ${t('Продажи')}: ${money(b.sales)} ${data.currency}`}
          badge={<Status status={b.active ? 'active' : 'inactive'}/>}>
          <dl className="fz-facts">
            <div><dt>{t('Кассы')}</dt><dd>{b.cashboxes}</dd></div>
            <div><dt>{t('Склады')}</dt><dd>{b.warehouses}</dd></div>
            <div><dt>{t('Сотрудники')}</dt><dd>{b.staff}</dd></div>
            <div><dt>{t('Заказы в работе')}</dt><dd>{b.openOrders}</dd></div>
            <div><dt>{t('Незавершённые рейсы')}</dt><dd>{b.activeTrips}</dd></div>
          </dl>
        </ExpandableCard>)}
      </div>
    </>}</Resource>
  </Module>;
}
