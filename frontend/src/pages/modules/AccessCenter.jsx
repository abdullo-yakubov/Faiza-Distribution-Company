// Identity & Access Center. Every decision shown here comes from the server; role policies are read-only.
import React, {useState} from 'react';
import {Module, Panel, Resource, DataTable, Status, Tabs, FormDialog, ExpandableCard} from '../../components/kit.jsx';
import {Select} from '../../components/PageParts.jsx';
import {Empty, Field} from '../../components/ui.jsx';
import {Check, Minus, TriangleAlert} from '../../components/icons.jsx';
import {api, download} from '../../services/api.js';
import {dateTimeText, rolesText} from '../../utils/format.js';
import {permissionName} from '../../utils/permissions.js';
import {t} from '../../i18n/index.js';

const scopes = {company: t('Вся компания'), branch: t('Свой филиал'), assigned: t('Только назначенные объекты'), own: t('Только свои записи')};
const flagNames = {
  inactive_with_roles: t('Отключён, но роли сохранены'),
  privileged_without_2fa: t('Привилегированная роль без двухфакторной защиты'),
  no_roles: t('Нет ни одной роли'),
};
const historyNames = {
  user_created: t('Пользователь создан'), user_updated: t('Пользователь изменён'), user_roles_changed: t('Роли изменены'),
  user_role_change_denied: t('Изменение ролей отклонено'), user_modify_denied: t('Изменение пользователя отклонено'), user_blocked: t('Пользователь заблокирован'),
  user_password_reset: t('Пароль сброшен'), user_sessions_revoked: t('Сеансы завершены'), access_denied: t('Отказ в доступе'),
  delegation_created: t('Полномочие делегировано'), delegation_revoked: t('Делегирование отозвано'), org_assignment_changed: t('Изменено назначение в структуре'),
};

const roleName = (roles, code) => t(roles.find(r => r.code === code)?.name || code);

function Conflicts({items, roles}) {
  if (!items.length) return null;
  return <ul className="fz-list" aria-label={t('Конфликты обязанностей')}>
    {items.map(c => <li key={c.first + c.second} className={'fz-notice' + (c.blocking ? ' fz-notice-danger' : '')}>
      <TriangleAlert size={16} aria-hidden="true"/>
      <span><strong>{roleName(roles, c.first)} + {roleName(roles, c.second)}</strong> · {c.blocking ? t('запрещено') : t('требует контроля')}<br/>{t(c.reason)}</span>
    </li>)}
  </ul>;
}

function Matrix({policy, columns}) {
  // columns: [{title, permissions:Set}] — one for a single role, two when roles are compared.
  const rows = policy.modules.map(module => ({
    module,
    cells: columns.map(c => policy.actions.filter(a => c.permissions.has(`${module.code}.${a.code}`))),
  })).filter(r => r.cells.some(c => c.length));
  if (!rows.length) return <Empty text={t('У этой роли нет прав в новых модулях.')}/>;
  return <div className="table-scroll fz-matrix" tabIndex={0} role="region" aria-label={t('Матрица прав')}>
    <table>
      <caption className="tw:sr-only">{t('Матрица прав')}</caption>
      <thead><tr><th scope="col">{t('Модуль')}</th>{columns.map(c => <th key={c.title} scope="col">{c.title}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.module.code}>
        <th scope="row">{t(r.module.name)}</th>
        {r.cells.map((actions, index) => <td key={columns[index].title}>
          {actions.length
            ? <span className="fz-chips">{actions.map(a => <span key={a.code} className="badge fz-yes"><Check size={12} aria-hidden="true"/> {t(a.name)}</span>)}</span>
            : <span className="fz-no"><Minus size={14} aria-hidden="true"/> {t('Нет доступа')}</span>}
        </td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

function Roles({policy}) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('');
  const [selected, setSelected] = useState(policy.roles[0]?.code);
  const text = query.trim().toLowerCase();
  const list = policy.roles.filter(r => (!scope || r.scope === scope) && (!text || `${t(r.name)} ${r.code} ${t(r.responsibility)}`.toLowerCase().includes(text)));
  const role = policy.roles.find(r => r.code === selected);
  return <div className="fz-role-layout">
    <Panel title={t('Роли')}>
      <Field label={t('Поиск роли')}><input type="search" value={query} onChange={e => setQuery(e.target.value)}/></Field>
      <Select label={t('Область действия')} value={scope} onChange={setScope} required={false} placeholder={t('Любая')} options={Object.entries(scopes)}/>
      {list.length ? <ul className="fz-role-list">{list.map(r => <li key={r.code}>
        <button type="button" aria-current={r.code === selected ? 'true' : undefined} onClick={() => setSelected(r.code)}>{t(r.name)}</button>
      </li>)}</ul> : <Empty text={t('Роли не найдены.')}/>}
    </Panel>
    {role && <Panel title={t(role.name)} note={t(role.responsibility)}>
      <p className="muted">{t('Область действия')}: <strong>{scopes[role.scope] || role.scope}</strong> · {t('Системная политика: изменить её из интерфейса нельзя.')}</p>
      <Matrix policy={policy} columns={[{title: t('Разрешённые действия'), permissions: new Set(role.permissions)}]}/>
      {role.conflicts.length > 0 && <ExpandableCard title={t('Несовместимые роли')} summary={String(role.conflicts.length)}>
        <ul className="fz-list">{role.conflicts.map(c => <li key={c.with + c.reason}><strong>{roleName(policy.roles, c.with)}</strong> · {c.blocking ? t('запрещено') : t('требует контроля')} — {t(c.reason)}</li>)}</ul>
      </ExpandableCard>}
    </Panel>}
  </div>;
}

function Compare({policy}) {
  const [first, setFirst] = useState('accountant');
  const [second, setSecond] = useState('treasurer');
  const options = policy.roles.map(r => [r.code, t(r.name)]);
  const a = policy.roles.find(r => r.code === first);
  const b = policy.roles.find(r => r.code === second);
  const conflicts = a?.conflicts.filter(c => c.with === second) || [];
  return <Panel title={t('Сравнение ролей')}>
    <div className="fz-toolbar">
      <Select label={t('Первая роль')} value={first} onChange={setFirst} placeholder="" options={options}/>
      <Select label={t('Вторая роль')} value={second} onChange={setSecond} placeholder="" options={options}/>
    </div>
    <Conflicts roles={policy.roles} items={conflicts.map(c => ({first, second, blocking: c.blocking, reason: c.reason}))}/>
    {a && b && first !== second
      ? <Matrix policy={policy} columns={[{title: t(a.name), permissions: new Set(a.permissions)}, {title: t(b.name), permissions: new Set(b.permissions)}]}/>
      : <Empty text={t('Выберите две разные роли.')}/>}
  </Panel>;
}

function RoleDialog({policy, person, onClose, onDone}) {
  const [roles, setRoles] = useState(person.roles);
  const [password, setPassword] = useState('');
  const added = roles.filter(r => !person.roles.includes(r));
  const warnings = policy.roles.filter(r => roles.includes(r.code))
    .flatMap(r => r.conflicts.filter(c => roles.includes(c.with) && r.code < c.with).map(c => ({first: r.code, second: c.with, blocking: c.blocking, reason: c.reason})));
  const toggle = code => setRoles(list => list.includes(code) ? list.filter(x => x !== code) : [...list, code]);
  return <FormDialog title={t('Изменить роли')} submitLabel={t('Подтвердить изменение')} danger onClose={onClose} onSubmit={async () => {
    await api('/users/' + person.id, {method: 'PATCH', body: {roles, confirmPassword: password || null}});
    onDone();
  }}>
    <p><strong>{person.fullName}</strong></p>
    <fieldset className="fz-chips"><legend>{t('Роли')}</legend>
      {policy.roles.map(r => <label key={r.code} className="checkbox"><input type="checkbox" checked={roles.includes(r.code)} onChange={() => toggle(r.code)}/> {t(r.name)}</label>)}
    </fieldset>
    <Conflicts roles={policy.roles} items={warnings}/>
    <p className="fz-notice">{t('После изменения ролей все сеансы пользователя будут завершены.')}{added.length > 0 && <> {t('Добавляются:')} {rolesText(added)}</>}</p>
    <Field label={t('Ваш пароль для подтверждения')}><input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}/></Field>
  </FormDialog>;
}

function Sessions({person}) {
  const [revoking, setRevoking] = useState(false);
  return <Resource source={`/users/${person.id}/sessions`}>{(sessions, reload) => <>
    <h3>{t('Активные сеансы')}</h3>
    <DataTable caption={t('Активные сеансы')} rows={sessions} empty={t('Активных сеансов нет.')} columns={[
      {key: 'userAgent', title: t('Устройство')},
      {key: 'ipAddress', title: 'IP'},
      {key: 'lastActivityAt', title: t('Последняя активность'), render: s => dateTimeText(s.lastActivityAt)},
    ]}/>
    {sessions.length > 0 && <button type="button" className="button danger" onClick={() => setRevoking(true)}>{t('Завершить все сеансы')}</button>}
    {revoking && <FormDialog title={t('Завершить все сеансы?')} submitLabel={t('Завершить все сеансы')} danger onClose={() => setRevoking(false)} onSubmit={async () => {
      await api(`/users/${person.id}/sessions`, {method: 'DELETE'});
      reload();
    }}><p>{person.fullName}</p></FormDialog>}
  </>}</Resource>;
}

function Effective({policy, id, canManage, onChanged}) {
  const [editing, setEditing] = useState(false);
  return <Resource source={`/access/users/${id}/effective`}>{(person, reload) => <Panel title={person.fullName} note={rolesText(person.roles)}
    actions={canManage && <button type="button" className="button secondary" onClick={() => setEditing(true)}>{t('Изменить роли')}</button>}>
    <Conflicts roles={policy.roles} items={person.conflicts}/>
    <dl className="fz-facts">
      <div><dt>{t('Статус')}</dt><dd><Status status={person.active ? 'active' : 'inactive'}/></dd></div>
      <div><dt>{t('Филиалы')}</dt><dd>{person.allBranches ? t('Все филиалы') : person.branches.join(', ') || t('Нет')}</dd></div>
      <div><dt>{t('Кассы')}</dt><dd>{person.cashboxes.join(', ') || t('Нет')}</dd></div>
    </dl>
    <h3>{t('Действующие права')}</h3>
    <Matrix policy={policy} columns={[{title: t('Разрешённые действия'), permissions: new Set([...person.permissions, ...person.delegated.map(d => d.permission)])}]}/>
    {person.delegated.length > 0 && <>
      <h3>{t('Получено по делегированию')}</h3>
      <ul className="fz-list">{person.delegated.map((d, i) => <li key={i}>{permissionName(d.permission)} — {d.from}, {t('до')} {dateTimeText(d.endsAt)}</li>)}</ul>
    </>}
    {canManage && <Sessions person={person}/>}
    {editing && <RoleDialog policy={policy} person={person} onClose={() => setEditing(false)} onDone={() => { reload(); onChanged(); }}/>}
  </Panel>}</Resource>;
}

function Users({policy, canManage, canExport}) {
  const [query, setQuery] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  async function exportList() {
    setError('');
    try { await download('/access/export', 'access-review.csv'); } catch (e) { setError(t(e.message)); }
  }
  return <Resource source="/access/users">{(users, reload) => {
    const text = query.trim().toLowerCase();
    const rows = users.filter(u => (!text || `${u.fullName} ${u.login}`.toLowerCase().includes(text)) && (!onlyIssues || u.conflicts.length || u.flags.length));
    return <>
      <Panel title={t('Проверка доступа')} actions={canExport && <button type="button" className="button secondary" onClick={exportList}>{t('Выгрузить CSV')}</button>}>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="fz-toolbar">
          <Field label={t('Поиск пользователя')}><input type="search" value={query} onChange={e => setQuery(e.target.value)}/></Field>
          <label className="checkbox"><input type="checkbox" checked={onlyIssues} onChange={e => setOnlyIssues(e.target.checked)}/> {t('Только с замечаниями')}</label>
        </div>
        <DataTable caption={t('Проверка доступа')} rows={rows} empty={t('Пользователи не найдены.')} columns={[
          {key: 'fullName', title: t('Пользователь'), render: u => <button type="button" className="text-btn" aria-pressed={selected === u.id} onClick={() => setSelected(u.id)}>{u.fullName}</button>},
          {key: 'login', title: t('Логин')},
          {key: 'roles', title: t('Роли'), render: u => rolesText(u.roles) || '—'},
          {key: 'active', title: t('Статус'), render: u => <Status status={u.active ? 'active' : 'inactive'}/>},
          {key: 'flags', title: t('Замечания'), render: u => {
            const notes = [...u.flags.map(f => flagNames[f] || f), ...u.conflicts.map(c => t(c.reason))];
            return notes.length ? <ul className="fz-list">{notes.map(n => <li key={n}>{n}</li>)}</ul> : '—';
          }},
        ]}/>
      </Panel>
      {selected && <Effective key={selected} policy={policy} id={selected} canManage={canManage} onChanged={reload}/>}
    </>;
  }}</Resource>;
}

function History() {
  const [userId, setUserId] = useState('');
  return <Panel title={t('История изменений доступа')}>
    <Resource source="/access/users">{users => <Select label={t('Кто выполнил')} value={userId} onChange={setUserId} required={false} placeholder={t('Все пользователи')} options={users.map(u => [u.id, u.fullName])}/>}</Resource>
    <Resource source={'/access/history' + (userId ? '?userId=' + userId : '')}>{rows => <DataTable caption={t('История изменений доступа')} rows={rows} columns={[
      {key: 'createdAt', title: t('Когда'), render: r => dateTimeText(r.createdAt)},
      {key: 'actor', title: t('Кто выполнил')},
      {key: 'action', title: t('Событие'), render: r => historyNames[r.action] || r.action},
      {key: 'result', title: t('Результат'), render: r => r.result === 'denied' ? <Status status="rejected"/> : t('Выполнено')},
      {key: 'details', title: t('Подробности'), render: r => r.details ? <code className="fz-details">{r.details}</code> : r.reason || '—'},
    ]}/>}</Resource>
  </Panel>;
}

export default function AccessCenter({user}) {
  return <Module>
    <Resource source={{policy: '/access/roles', me: '/access/me'}}>{({policy, me}) => {
      const can = permission => me.permissions.includes(permission);
      return <Tabs label={t('Разделы центра доступа')} tabs={[
        ['roles', t('Роли и права'), <Roles policy={policy}/>],
        ['compare', t('Сравнение ролей'), <Compare policy={policy}/>],
        ['users', t('Пользователи'), <Users policy={policy} canManage={user.roles.includes('admin')} canExport={can('access.export')}/>],
        ...(can('access.audit') ? [['history', t('История'), <History/>]] : []),
      ]}/>;
    }}</Resource>
  </Module>;
}
