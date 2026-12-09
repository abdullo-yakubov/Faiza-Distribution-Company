import React from 'react';
import {Pager,Empty} from '../components/ui';
import {rolesText} from '../utils/format.js';
import {t} from '../i18n/index.js';
import {StatusBadge} from '../components/StatusBadge.jsx';

// Раздел «Кадры»: справочник сотрудников только для чтения, без логинов, паролей, 2FA и касс.
export function HrPage({data,onPage}) {
  const items=Array.isArray(data?.items)?data.items:[];
  return <section className="panel">
    <div className="panel-heading"><div><h2>{t('Справочник сотрудников')}</h2><p>{t('Только просмотр: данные безопасности и доступ к кассам для роли «Кадры» не показываются.')}</p></div></div>
    <div className="table-scroll"><table>
      <thead><tr><th>{t('Сотрудник')}</th><th>{t('Табельный номер')}</th><th>{t('Роль')}</th><th>{t('Состояние')}</th></tr></thead>
      <tbody>{items.map(row=><tr key={row.id}>
        <td><strong>{row.fullName||t('Имя не указано')}</strong></td>
        <td>{row.employeeCode||'—'}</td>
        <td>{rolesText(row.roles||[])}</td>
        <td><StatusBadge status={row.active?'active':'inactive'}/></td>
      </tr>)}</tbody>
    </table>{!items.length&&<Empty text={t('Сотрудники не найдены.')}/>}</div>
    <Pager index={data?.page||1} total={data?.total||0} onChange={onPage}/>
  </section>;
}
