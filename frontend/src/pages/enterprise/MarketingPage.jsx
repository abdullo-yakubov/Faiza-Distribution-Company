import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {money, dateText, today} from '../../utils/format.js';
import {DataView, useResource} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {erpAbilities} from '../../app/erpAccess.js';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton, status, emptyStep} from './shared.jsx';

export function MarketingPage({currency = 'TJS', roles = []}) {
  const can = erpAbilities(roles);
  const [creating, setCreating] = useState(false);
  const [branches] = useResource('campaign-branches', signal =>
    can.marketing ? api('/branches', {signal}) : Promise.resolve([]));
  const [state, retry] = useResource('marketing-campaigns', async signal =>
    (await api('/distribution/campaigns', {signal})).map(({campaign, ...stats}) => ({...campaign, ...stats})));
  return <><DataView state={state} onRetry={retry} title={t('Маркетинг')}
    empty={can.marketing ? emptyStep(t('Кампаний пока нет.'), t('Создать кампанию'), () => setCreating(true)) : t('Кампаний пока нет.')}
    toolbar={can.marketing && actionButton(t('Создать кампанию'), () => setCreating(true))}
    columns={[
      {key: 'name', label: t('Название')},
      {key: 'startDate', label: t('Период'), render: row => dateText(row.startDate) + ' — ' + dateText(row.endDate)},
      {key: 'budget', label: t('Бюджет'), numeric: true, render: row => money(row.budget) + ' ' + currency},
      {key: 'spent', label: t('Расходы'), numeric: true, render: row => money(row.spent) + ' ' + currency},
      {key: 'status', label: t('Состояние'), render: row => status(row.status)}
    ]}/>
    {creating && <EnterpriseAction title={t('Создать кампанию')} path="/distribution/campaigns"
      onClose={() => setCreating(false)} onSaved={retry} serialize={(values, requestKey) => ({
        ...values, branchId: Number(values.branchId), requestKey
      })}>
      <Field label={t('Название')}><input name="name" required maxLength={200}/></Field>
      <OptionField name="kind" label={t('Вид')} options={[
        ['promotion', t('Акция')], ['tasting', t('Дегустация')], ['merchandising', t('Мерчендайзинг')],
        ['brand_promotion', t('Продвижение бренда')], ['advertising', t('Реклама')]
      ]}/>
      <Field label={t('С')}><input name="startDate" type="date" required defaultValue={today()}/></Field>
      <Field label={t('По')}><input name="endDate" type="date" required defaultValue={today()}/></Field>
      {branches.status === 'error' && <p className="error" role="alert">{branches.error.message}</p>}
      <OptionField name="branchId" label={t('Филиал')}
        options={rowsOf(branches).filter(branch => branch.active).map(branch => [branch.id, branch.name])}/>
      <Field label={t('Бюджет')}><input name="budget" type="number" min="0" step="0.01" required/></Field>
    </EnterpriseAction>}
  </>;
}
