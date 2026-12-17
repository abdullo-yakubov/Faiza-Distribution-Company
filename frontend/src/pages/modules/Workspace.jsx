import React from 'react';
import {Module, Panel, Resource, DataTable} from '../../components/kit.jsx';
import {RoleFocus} from '../../components/RoleFocus.jsx';
import {rolesText, dateTimeText} from '../../utils/format.js';
import {permissionName} from '../../utils/permissions.js';
import {t} from '../../i18n/index.js';

export default function Workspace({user, go}) {
  return <Module>
    <Resource source={{org: '/organization/me', access: '/access/me'}}>{({org, access}) => <>
      <Panel title={user.fullName} note={rolesText(access.roles)}>
        <dl className="fz-facts">
          <div><dt>{t('Подразделение')}</dt><dd>{org.department || t('Не назначено')}</dd></div>
          <div><dt>{t('Должность')}</dt><dd>{org.position || t('Не назначена')}</dd></div>
          <div><dt>{t('Непосредственный руководитель')}</dt><dd>{org.manager || t('Не назначен')}</dd></div>
          <div><dt>{t('Прямые подчинённые')}</dt><dd>{org.reports.length ? org.reports.map(r => r.fullName).join(', ') : t('Нет')}</dd></div>
        </dl>
      </Panel>
      <RoleFocus roles={access.roles} onGo={go}/>
      {access.delegations.length > 0 && <Panel title={t('Делегированные вам полномочия')}>
        <DataTable caption={t('Делегированные вам полномочия')} rows={access.delegations} columns={[
          {key: 'permission', title: t('Право'), render: d => permissionName(d.permission)},
          {key: 'from', title: t('От кого')},
          {key: 'endsAt', title: t('Действует до'), render: d => dateTimeText(d.endsAt)},
        ]}/>
      </Panel>}
    </>}</Resource>
  </Module>;
}
