import React, {useState} from 'react';
import {Module, Panel, Resource, DataTable, Status, Tabs, FormDialog} from '../../components/kit.jsx';
import {Select} from '../../components/PageParts.jsx';
import {Empty, Field} from '../../components/ui.jsx';
import {api} from '../../services/api.js';
import {t} from '../../i18n/index.js';

// Renders a forest by parent id. The server rejects loops, and "seen" keeps rendering finite in any case.
function Tree({items, parentOf, render, parent = null, seen = new Set()}) {
  const ids = new Set(items.map(x => x.key));
  const children = items.filter(x => parent === null ? !ids.has(parentOf(x)) : parentOf(x) === parent).filter(x => !seen.has(x.key));
  if (!children.length) return null;
  return <ul className={parent === null ? 'fz-tree' : undefined}>
    {children.map(item => <li key={item.key}>
      <div className="fz-node">{render(item)}</div>
      <Tree items={items} parentOf={parentOf} render={render} parent={item.key} seen={new Set([...seen, item.key])}/>
    </li>)}
  </ul>;
}

function DepartmentDialog({data, department, onClose, onDone}) {
  const [form, setForm] = useState({
    code: department?.code || '', name: department?.name || '', parentId: department?.parentId || '', branchId: department?.branchId || '', active: department?.active ?? true,
  });
  const set = key => value => setForm(f => ({...f, [key]: value}));
  return <FormDialog title={department ? t('Изменить подразделение') : t('Новое подразделение')} onClose={onClose} onSubmit={async () => {
    await api('/organization/departments' + (department ? '/' + department.id : ''), {method: department ? 'PUT' : 'POST', body: {
      ...form, parentId: form.parentId ? Number(form.parentId) : null, branchId: form.branchId ? Number(form.branchId) : null,
    }});
    onDone();
  }}>
    <Field label={t('Код')}><input required maxLength={30} value={form.code} onChange={e => set('code')(e.target.value)}/></Field>
    <Field label={t('Название')}><input required minLength={2} maxLength={160} value={form.name} onChange={e => set('name')(e.target.value)}/></Field>
    <Select label={t('Входит в подразделение')} value={form.parentId} onChange={set('parentId')} required={false} placeholder={t('Верхний уровень')}
      options={data.departments.filter(d => d.id !== department?.id).map(d => [d.id, d.name])}/>
    <Select label={t('Филиал')} value={form.branchId} onChange={set('branchId')} required={false} placeholder={t('Вся компания')} options={data.branches.map(b => [b.id, b.name])}/>
    <label className="checkbox"><input type="checkbox" checked={form.active} onChange={e => set('active')(e.target.checked)}/> {t('Действует')}</label>
  </FormDialog>;
}

function PositionDialog({data, onClose, onDone}) {
  const [form, setForm] = useState({code: '', title: '', departmentId: ''});
  const set = key => value => setForm(f => ({...f, [key]: value}));
  return <FormDialog title={t('Новая должность')} onClose={onClose} onSubmit={async () => {
    await api('/organization/positions', {method: 'POST', body: {...form, departmentId: Number(form.departmentId), active: true}});
    onDone();
  }}>
    <Field label={t('Код')}><input required maxLength={30} value={form.code} onChange={e => set('code')(e.target.value)}/></Field>
    <Field label={t('Название')}><input required minLength={2} maxLength={160} value={form.title} onChange={e => set('title')(e.target.value)}/></Field>
    <Select label={t('Подразделение')} value={form.departmentId} onChange={set('departmentId')} options={data.departments.filter(d => d.active).map(d => [d.id, d.name])}/>
  </FormDialog>;
}

function AssignDialog({data, person, onClose, onDone}) {
  const current = data.assignments.find(a => a.userId === person.id);
  const [form, setForm] = useState({departmentId: current?.departmentId || '', positionId: current?.positionId || '', managerId: current?.managerId || ''});
  const set = key => value => setForm(f => ({...f, [key]: value, ...(key === 'departmentId' ? {positionId: ''} : {})}));
  return <FormDialog title={t('Назначение сотрудника')} onClose={onClose} onSubmit={async () => {
    await api('/organization/assignments/' + person.id, {method: 'PUT', body: {
      departmentId: Number(form.departmentId), positionId: form.positionId ? Number(form.positionId) : null, managerId: form.managerId || null,
    }});
    onDone();
  }}>
    <p><strong>{person.fullName}</strong></p>
    <Select label={t('Подразделение')} value={form.departmentId} onChange={set('departmentId')} options={data.departments.filter(d => d.active).map(d => [d.id, d.name])}/>
    <Select label={t('Должность')} value={form.positionId} onChange={set('positionId')} required={false} placeholder={t('Не назначена')}
      options={data.positions.filter(p => p.active && p.departmentId === Number(form.departmentId)).map(p => [p.id, p.title])}/>
    <Select label={t('Непосредственный руководитель')} value={form.managerId} onChange={set('managerId')} required={false} placeholder={t('Не назначен')}
      options={data.people.filter(p => p.active && p.id !== person.id).map(p => [p.id, p.fullName])}/>
  </FormDialog>;
}

function Structure({data, reload}) {
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const departmentName = id => data.departments.find(d => d.id === id)?.name;
  const positionName = id => data.positions.find(p => p.id === id)?.title;
  const personName = id => data.people.find(p => p.id === id)?.fullName;
  const assignment = id => data.assignments.find(a => a.userId === id);
  const managers = new Set(data.assignments.map(a => a.managerId).filter(Boolean));
  const chart = data.people.filter(p => p.active && (assignment(p.id) || managers.has(p.id))).map(p => ({...p, key: p.id}));

  const orgChart = <Panel title={t('Схема подчинения')} note={t('Строится по назначенным руководителям.')}>
    {chart.length ? <Tree items={chart} parentOf={p => assignment(p.key)?.managerId} render={p => <>
      <strong>{p.fullName}</strong>
      <small>{[positionName(assignment(p.key)?.positionId), departmentName(assignment(p.key)?.departmentId)].filter(Boolean).join(' · ') || t('Без назначения')}</small>
    </>}/> : <Empty text={t('Назначений пока нет.')}/>}
  </Panel>;

  const departments = <Panel title={t('Подразделения')} actions={data.canEdit && <button type="button" className="button primary" onClick={() => setDialog({type: 'department'})}>{t('Добавить подразделение')}</button>}>
    {data.departments.length ? <Tree items={data.departments.map(d => ({...d, key: d.id}))} parentOf={d => d.parentId} render={d => <>
      <strong>{d.name}</strong> <Status status={d.active ? 'active' : 'inactive'}/>
      <small>{d.code} · {data.branches.find(b => b.id === d.branchId)?.name || t('Вся компания')}</small>
      {data.canEdit && <button type="button" className="text-btn" onClick={() => setDialog({type: 'department', department: d})}>{t('Изменить')}</button>}
    </>}/> : <Empty text={t('Подразделения ещё не созданы.')}/>}
  </Panel>;

  const positions = <Panel title={t('Должности')} actions={data.canEdit && <button type="button" className="button primary" onClick={() => setDialog({type: 'position'})}>{t('Добавить должность')}</button>}>
    <DataTable caption={t('Должности')} rows={data.positions} empty={t('Должности ещё не созданы.')} columns={[
      {key: 'code', title: t('Код')},
      {key: 'title', title: t('Название')},
      {key: 'departmentId', title: t('Подразделение'), render: p => departmentName(p.departmentId)},
      {key: 'active', title: t('Статус'), render: p => <Status status={p.active ? 'active' : 'inactive'}/>},
    ]}/>
  </Panel>;

  const people = <Panel title={t('Назначения сотрудников')}>
    <DataTable caption={t('Назначения сотрудников')} rows={data.people.filter(p => p.active)} columns={[
      {key: 'fullName', title: t('Сотрудник')},
      {key: 'department', title: t('Подразделение'), render: p => departmentName(assignment(p.id)?.departmentId) || '—'},
      {key: 'position', title: t('Должность'), render: p => positionName(assignment(p.id)?.positionId) || '—'},
      {key: 'manager', title: t('Руководитель'), render: p => personName(assignment(p.id)?.managerId) || '—'},
      ...(data.canAssign ? [{key: 'actions', title: t('Действия'), render: p => <button type="button" className="text-btn" onClick={() => setDialog({type: 'assign', person: p})}>{t('Назначить')}</button>}] : []),
    ]}/>
  </Panel>;

  return <>
    <Tabs label={t('Разделы структуры')} tabs={[
      ['chart', t('Схема'), orgChart], ['departments', t('Подразделения'), departments], ['positions', t('Должности'), positions], ['people', t('Назначения'), people],
    ]}/>
    {dialog?.type === 'department' && <DepartmentDialog data={data} department={dialog.department} onClose={close} onDone={reload}/>}
    {dialog?.type === 'position' && <PositionDialog data={data} onClose={close} onDone={reload}/>}
    {dialog?.type === 'assign' && <AssignDialog data={data} person={dialog.person} onClose={close} onDone={reload}/>}
  </>;
}

export default function Organization() {
  return <Module><Resource source="/organization/structure">{(data, reload) => <Structure data={data} reload={reload}/>}</Resource></Module>;
}
