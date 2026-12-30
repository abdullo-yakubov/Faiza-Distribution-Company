import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {money, today} from '../../utils/format.js';
import {DataView, useResource, Badge} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {t} from '../../i18n/index.js';

export function BanksPage({canManageBanks}) {
  const [account, setAccount] = useState(null);
  const [state, retry] = useResource('bank-accounts', signal => api('/finance/bank-accounts', {signal}));
  return <><DataView state={state} onRetry={retry} title={t('Банковские счета')} hint={t('Остаток рассчитан сервером на сегодняшнюю дату по проведённым банковским операциям.')}
    empty={t('Банковских счетов пока нет. Счета открывает бухгалтер или администратор.')} searchPlaceholder={t('Банк, счёт или филиал')}
    columns={[
      {key: 'name', label: t('Счёт'), render: r => <><strong>{r.name}</strong><small className="fz-sub">{r.number}</small></>, search: r => r.name + ' ' + r.number},
      {key: 'bank', label: t('Банк')},
      {key: 'branch', label: t('Филиал')},
      {key: 'currency', label: t('Валюта')},
      {key: 'balance', label: t('Остаток'), numeric: true, render: r => <strong className="fz-money">{money(r.balance)} {r.currency}</strong>, search: () => ''},
      {key: 'active', label: t('Состояние'), render: r => r.active === false ? <Badge tone="muted">{t('Закрыт')}</Badge> : <Badge tone="ok">{t('Открыт')}</Badge>, search: () => ''},
      ...(canManageBanks ? [{key: 'actions', label: t('Действия'), render: row => row.active &&
        <button type="button" className="button secondary" aria-label={t('Провести банковскую операцию') + ': ' + row.name} title={t('Провести банковскую операцию')} onClick={() => setAccount(row)}>{t('Провести')}</button>}] : [])
    ]}/>
    {account && <EnterpriseAction title={t('Провести банковскую операцию')} path="/finance/bank-transactions"
      onClose={() => setAccount(null)} onSaved={retry}
      serialize={(values, requestKey) => ({...values, bankAccountId: account.id, requestKey})}>
      <p>{account.name} · {account.currency}</p>
      <OptionField name="kind" label={t('Вид')} options={[
        ['receipt', t('Поступление')], ['payment', t('Расход')], ['fee', t('Комиссия')]
      ]}/>
      <Field label={t('Дата')}><input name="date" type="date" required defaultValue={today()} max={today()}/></Field>
      <Field label={t('Сумма')}><input name="amount" type="number" required min="0.01" step="0.01"/></Field>
      <Field label={t('Назначение платежа')}><textarea name="description" required maxLength={500}/></Field>
    </EnterpriseAction>}
  </>;
}
