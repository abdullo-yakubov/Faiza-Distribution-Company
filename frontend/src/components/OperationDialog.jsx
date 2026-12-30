import React,{useEffect,useRef,useState} from 'react';
import {api} from '../services/api.js';
import '../styles/features/cashier.css';
import {Download,ShieldCheck,Send,Copy} from './icons.jsx';
import {approvalStatus} from './StatusBadge.jsx';
import {Dialog} from './Dialog';
import {Field} from './ui';
import {PasswordInput} from './PasswordInput';
import {money,dateText,normalizeAmount,sumAmounts,today,roleLabels} from '../utils/format.js';
import {t} from '../i18n/index.js';
import {newContactErrors} from '../utils/hr.js';

const categoryKey=(userId,type)=>'faiza.lastCategory.'+userId+'.'+type;
// Память о категории — только удобство: без localStorage форма работает как раньше.
export function lastCategory(userId,type,categories,storage){
  try{const id=(storage||window.localStorage).getItem(categoryKey(userId,type));return categories.some(c=>String(c.id)===id&&c.type===type&&c.active)?id:'';}catch{return '';}
}
export function rememberCategory(userId,type,id,storage){
  try{(storage||window.localStorage).setItem(categoryKey(userId,type),String(id));}catch{}
}
const isOver=(next,limit)=>{const over=sumAmounts([next,'-'+String(limit)]);return over!=='0.00'&&!over.startsWith('-');};
// Только подсказка до отправки: окончательно проверяет сервер.
export function postingPreview(balance,type,amount,limit){
  const next=sumAmounts([String(balance),(type==='expense'?'-':'')+amount]);
  return {next,negative:next.startsWith('-'),overLimit:type==='income'&&limit!=null&&isOver(next,limit)};
}
export const needsApproval=(type,amount,threshold)=>type==='expense'&&Number(threshold)>0&&!sumAmounts([amount,'-'+String(threshold)]).startsWith('-');

export function OperationDialog({modal,boxes,currency,user,roles=[],busy,error,onClose,onSave,onModal,onDownload,financeWrite=true}) {
  const row=modal.row;
  const [values,setValues]=useState(()=>({...row,type:modal.type||row?.type||'income',date:row?.date||today(),cashboxId:String(row?.cashboxId||modal.box||boxes.find(x=>x.active)?.id||''),amount:row?.amount||'',categoryId:String(row?.categoryId||(!row&&modal.kind==='operation'?lastCategory(user.id,modal.type||'income',modal.categories||[]):'')),counterpartyId:String(row?.counterpartyId||''),description:row?.description||''}));
  const [errors,setErrors]=useState({});
  useEffect(()=>{if(error)document.querySelector('.accessible-dialog .error')?.scrollIntoView({block:'nearest'});},[error]);
  const [search,setSearch]=useState('');
  const [balance,setBalance]=useState(null);
  const [threshold,setThreshold]=useState(null);
  const sending=useRef(false);
  const creating=modal.kind==='operation'&&!row;
  // Эффект родителя выполняется после эффекта Dialog, поэтому фокус остаётся на сумме.
  useEffect(()=>{if(modal.kind==='operation')document.getElementById('field-amount')?.focus();},[modal.kind,modal.key]);
  useEffect(()=>{
    if(modal.kind!=='operation'||!values.cashboxId)return;
    const controller=new AbortController();setBalance(null);
    api('/cashboxes/'+values.cashboxId+'/balance',{signal:controller.signal}).then(x=>setBalance(x.balance)).catch(()=>{});
    return()=>controller.abort();
  },[modal.kind,values.cashboxId]);
  useEffect(()=>{
    if(modal.kind!=='operation')return;
    const controller=new AbortController();
    api('/settings',{signal:controller.signal}).then(x=>setThreshold(x.approvalThreshold)).catch(()=>{});
    return()=>controller.abort();
  },[modal.kind]);
  let typed=null,preview=null,approval=Boolean(row?.requiresApproval);
  if(modal.kind==='operation'){
    try{
      typed=normalizeAmount(values.amount);
      approval=approval||needsApproval(values.type,typed,threshold);
      if(balance!==null)preview=postingPreview(balance,values.type,typed,boxes.find(b=>String(b.id)===values.cashboxId)?.balanceLimit);
    }catch{}
  }
  const field=(name,element)=>React.cloneElement(element,{name,id:'field-'+name,'aria-invalid':Boolean(errors[name]),'aria-describedby':errors[name]?'error-'+name:undefined,value:values[name]??'',onChange:e=>{const value=e.target.value;setValues(v=>({...v,[name]:value,...(name==='type'?{categoryId:row?'':lastCategory(user.id,value,modal.categories)}:{})}));setErrors(v=>({...v,[name]:null}));}});
  const titles={operation:row?t('Изменить черновик'):modal.type==='expense'?t('Новый расход'):t('Новый приход'),details:t('Карточка документа'),confirm:t('Проведение документа'),remove:t('Удаление черновика'),revokeAccess:t('Отзыв доступа к кассе'),reverse:t('Сторнирование'),categories:t('Новая категория'),counterparties:t('Новый контрагент'),cashboxes:t('Новая касса'),users:t('Новый пользователь'),access:t('Доступ к кассе'),directoryEdit:t('Изменение записи'),editUser:t('Изменение пользователя'),resetPassword:t('Сброс пароля сотрудника'),resetTwoFactor:t('Сброс двухфакторного входа'),submit:t('Отправка на согласование'),resetLinkResult:t('Ссылка для сброса пароля')};
  const privileged=user.roles.includes('admin')||user.roles.includes('accountant');
  // Автор или бухгалтер работают с черновиком и отклонённым документом; проводится черновик без согласования или согласованный.
  const owner=financeWrite&&(privileged||row?.authorId===user.id);
  const editable=owner&&['draft','rejected'].includes(row?.status);
  const postable=owner&&(row?.status==='approved'||row?.status==='draft'&&!row?.requiresApproval);
  const submittable=owner&&row?.requiresApproval&&row?.status==='draft';
  const input=(label,name,element)=> <Field label={label} error={errors[name]} errorId={'error-'+name}>{field(name,element)}</Field>;
  async function submit(e) {
    e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));const postNow=e.nativeEvent?.submitter?.value==='post';
    if(modal.kind==='operation'){
      const invalid={};let amount;
      try{amount=normalizeAmount(values.amount);}catch(e){invalid.amount=e.message;}
      if(!modal.categories.some(c=>String(c.id)===values.categoryId&&c.type===values.type&&(c.active||c.id===row?.categoryId&&c.type===row?.type)))invalid.categoryId=t('Выберите категорию для этого типа операции.');
      if(!values.description.trim())invalid.description=t('Укажите основание операции.');
      if(!values.date||values.date>today())invalid.date=t('Выберите дату не позднее сегодняшней.');
      if(!boxes.some(b=>String(b.id)===values.cashboxId&&b.active))invalid.cashboxId=t('Выберите доступную активную кассу.');
      setErrors(invalid);if(Object.keys(invalid).length){setTimeout(()=>document.getElementById('field-'+Object.keys(invalid)[0])?.focus(),0);return;}
      if(sending.current)return;
      sending.current=true;
      if(!row)rememberCategory(user.id,values.type,values.categoryId);
      try{await onSave({...values,amount,cashboxId:Number(values.cashboxId),categoryId:Number(values.categoryId),counterpartyId:values.counterpartyId?Number(values.counterpartyId):null,documentTypeId:null,version:row?.version,requestKey:modal.key,...(!row&&postNow?{postNow:true}:{})});}
      finally{sending.current=false;}
    }else{
      if(['users','editUser'].includes(modal.kind)){data.roles=new FormData(e.currentTarget).getAll('roles');const invalid=modal.kind==='users'?newContactErrors(data.phone,data.phone2):{};if(!data.roles.length)invalid.roles=t('Выберите хотя бы одну роль.');setErrors(invalid);if(Object.keys(invalid).length)return;}
      await onSave(data);
    }
  }
  let footer;
  if(modal.kind==='details')footer=<><button className="button secondary" disabled={busy} onClick={()=>onDownload('/operations/'+row.id+'/document.pdf','Faiza-'+row.id+'.pdf')}><Download size={18}/>{t('PDF документа')}</button>{editable&&<><button className="button secondary" onClick={()=>onModal({...modal,kind:'operation',type:row.type})}>{t('Изменить')}</button>{row.status==='draft'&&<button className="button danger" onClick={()=>onModal({kind:'remove',row})}>{t('Удалить черновик')}</button>}</>}{submittable&&<button className="button primary" onClick={()=>onModal({kind:'submit',row})}><Send size={17} aria-hidden="true"/>{t('Отправить на согласование')}</button>}{postable&&<button className="button primary" onClick={()=>onModal({kind:'confirm',row})}>{t('Провести')}</button>}{financeWrite&&privileged&&row.status==='posted'&&!row.isReversal&&!row.reversalId&&<button className="button danger" onClick={()=>onModal({kind:'reverse',row})}>{t('Сторнировать')}</button>}</>;
  else if(modal.kind==='revokeAccess')footer=<><button type="button" className="button secondary" disabled={busy} onClick={onClose}>{t('Отмена')}</button><button type="button" className="button danger" disabled={busy} onClick={()=>onSave()}>{busy?t('Отзыв…'):t('Отозвать доступ')}</button></>;
  else if(modal.kind==='resetTwoFactor')footer=<><button type="button" className="button secondary" disabled={busy} onClick={onClose}>{t('Отмена')}</button><button form="document-form" className="button danger" disabled={busy}>{busy?t('Выполнение…'):t('Сбросить')}</button></>;
  else if(modal.kind==='resetLinkResult')footer=<button type="button" className="button primary" onClick={onClose}>{t('Готово')}</button>;
  else if(['confirm','remove','submit'].includes(modal.kind))footer=<><button className="button secondary" disabled={busy} onClick={onClose}>{t('Отмена')}</button><button className={'button '+(modal.kind==='remove'?'danger':'primary')} disabled={busy} onClick={()=>onSave()}>{busy?t('Выполнение…'):modal.kind==='remove'?t('Удалить черновик'):modal.kind==='submit'?t('Отправить'):t('Подтвердить проведение')}</button></>;
  else if(creating)footer=<><button type="button" className="button secondary cashier-cancel" disabled={busy} onClick={onClose}>{t('Отмена')}</button>{!approval&&<button form="document-form" type="submit" value="post" className="button primary" disabled={busy}>{busy?t('Сохранение…'):t('Провести')}</button>}<button form="document-form" type="submit" value="draft" className={'button cashier-draft '+(approval?'primary':'secondary')} disabled={busy}>{t('Сохранить черновик')}</button></>;
  else footer=<><button type="button" className="button secondary" disabled={busy} onClick={onClose}>{t('Отмена')}</button><button form="document-form" className="button primary" disabled={busy}>{busy?t('Сохранение…'):modal.kind==='resetPassword'?t('Создать ссылку'):t('Сохранить')}</button></>;
  return <Dialog title={titles[modal.kind]} footer={footer} busy={busy} onClose={onClose}>{error&&<div className="error" role="alert">{error}</div>}
    {modal.kind==='details'?<div className="document-detail"><span className={'badge status-'+(approvalStatus[row.status]?.[1]||'draft')}>{row.status==='posted'?t('Проведено'):row.status==='draft'?t('Черновик — не влияет на остаток'):approvalStatus[row.status]?.[0]||row.status}</span>{row.requiresApproval&&row.status!=='posted'&&<p className="form-hint">{row.status==='pending_approval'?t('Документ ждёт решения второго сотрудника. Остаток не изменится до согласования и проведения.'):row.status==='approved'?t('Документ согласован. Проведите его, чтобы изменить остаток.'):row.status==='rejected'?t('Документ отклонён. Исправьте его и отправьте на согласование повторно.'):t('Сумма превышает порог: перед проведением документ нужно отправить на согласование.')}</p>}<h3>{row.documentNumber||t('Черновик №')+row.id}</h3><div className={'detail-amount '+row.type}>{row.type==='income'?t('Приход +'):t('Расход −')} {money(row.amount)} <small>{currency}</small></div><dl>{[[t('Дата'),dateText(row.date)],[t('Касса'),boxes.find(b=>b.id===row.cashboxId)?.name||t('Касса №')+row.cashboxId],[t('Основание'),row.description],[t('Категория'),row.category||t('Не указана')],[t('Контрагент'),row.counterparty||t('Не указан')],[t('Автор'),row.createdBy||t('Автор не указан')],[t('Причина сторно'),row.reversalReason],[t('Причина отклонения'),row.rejectionReason],[t('Связанный документ'),row.reversalId?t('Сторно №')+row.reversalId:row.reversalOfId?t('Исходный документ №')+row.reversalOfId:null]].map(([label,value])=>value&&<React.Fragment key={label}><dt>{label}</dt><dd>{value}</dd></React.Fragment>)}</dl></div>
    :modal.kind==='confirm'?<><h3>{row.type==='income'?t('Приход'):t('Расход')}: {money(row.amount)} {currency}</h3><p>{t('Касса:')} <strong>{boxes.find(b=>b.id===row.cashboxId)?.name}</strong>.</p><p>{t('Документ изменит остаток. После проведения его нельзя редактировать или удалить. Расход сверх остатка запрещён.')}</p></>
    :modal.kind==='remove'?<p>{t('Удалить черновик №')}{row.id}{t('? Он не влияет на остаток. Проведённые документы не удаляются.')}</p>
    :modal.kind==='revokeAccess'?<p>{t('Сотрудник')} <strong>{modal.userName}</strong> {t('потеряет доступ к кассе')} <strong>{modal.boxName}</strong>{t('. Отозвать назначение?')}</p>
    :modal.kind==='submit'?<><h3>{row.documentNumber||t('Черновик №')+row.id}: {money(row.amount)} {currency}</h3><p>{t('Документ получит другой сотрудник с правом согласования. Пока решение не принято, документ нельзя изменить, а остаток не меняется.')}</p></>
    :modal.kind==='resetLinkResult'?<ResetLinkResult result={modal.result} name={row.fullName}/>
    :<form id="document-form" onSubmit={submit} noValidate={modal.kind==='operation'}>
      {modal.kind==='operation'&&<><p className="required-hint">{t('Поля со знаком * обязательны.')}</p>
        {input(t('Сумма,')+' '+currency+' *','amount',<input className="cashier-money-input" inputMode="decimal" type="text" required placeholder={t('Например, 1 500,25')} maxLength={24}/>)}
        {preview&&<div role="status"><p className="cashier-preview">{t('Остаток после проведения:')} <strong>{money(preview.next)} {currency}</strong></p>{preview.negative&&<p className="warning">{t('В кассе не хватает денег. Провести такой расход нельзя.')}</p>}{preview.overLimit&&<p className="warning">{t('Остаток превысит лимит кассы. Провести такой приход нельзя.')}</p>}</div>}
        {approval&&<p className="warning" role="status">{t('Нужно согласование: сохраните черновик и отправьте его на согласование.')}</p>}
        {modal.parties.length>0&&<Field label={t('Поиск контрагента')}><input type="search" autoComplete="off" value={search} placeholder={t('Начните вводить название')} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key!=='Enter')return;e.preventDefault();const found=modal.parties.find(c=>c.active&&matches(c,search));if(search.trim()&&found){setValues(v=>({...v,counterpartyId:String(found.id)}));setSearch('');}}}/></Field>}
        {input(t('Контрагент'),'counterpartyId',<select><option value="">{t('Не указан')}</option>{modal.parties.filter(c=>String(c.id)===values.counterpartyId||(c.active||c.id===row?.counterpartyId)&&matches(c,search)).map(c=><option key={c.id} value={c.id}>{c.name}{!c.active?(' '+t('(в архиве)')):''}</option>)}</select>)}
        {input(t('Категория *'),'categoryId',<select required><option value="">{t('Выберите категорию')}</option>{modal.categories.filter(c=>c.type===values.type&&(c.active||c.id===row?.categoryId&&values.type===row.type)).map(c=><option key={c.id} value={c.id}>{c.name}{!c.active?(' '+t('(в архиве)')):''}</option>)}</select>)}
        {input(t('Основание *'),'description',<textarea required maxLength={1000} placeholder={t('За что получены или выданы средства')}/>)}
        <div className="form-row">{input(t('Тип операции *'),'type',<select><option value="income">{t('Приход')}</option><option value="expense">{t('Расход')}</option></select>)}{input(t('Дата *'),'date',<input type="date" required max={today()}/>)}</div>
        {input(t('Касса *'),'cashboxId',<select required><option value="">{t('Выберите кассу')}</option>{boxes.filter(b=>b.active).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>)}
        <p className="form-hint"><ShieldCheck size={18}/>{row?t('Изменяется только черновик.'):t('После проведения документ нельзя изменить.')} {t('Остаток изменится только после проведения.')}</p></>}
      {modal.kind==='reverse'&&<><div className="warning">{t('Будет создан обратный черновик на')} {money(row.amount)} {currency}{t('. Касса:')} {boxes.find(b=>b.id===row.cashboxId)?.name}{t('. До проведения сторно остаток не изменится.')}</div><Field label={t('Дата *')}><input type="date" name="date" required defaultValue={today()} min={row.date} max={today()}/></Field><Field label={t('Причина сторнирования *')}><textarea name="reason" required minLength={3} maxLength={500}/></Field></>}
      {modal.kind==='directoryEdit'&&<><Field label={t('Название *')}><input name="name" defaultValue={row.name} required maxLength={160}/></Field><Field label={t('Состояние')}><select name="active" defaultValue={String(row.active)}><option value="true">{t('Активен')}</option><option value="false">{t('Архив')}</option></select></Field><p className="field-hint">{t('Архивная запись остаётся в истории документов, но недоступна для новых операций.')}</p></>}
      {['categories','counterparties','cashboxes'].includes(modal.kind)&&<Field label={t('Название *')}><input name="name" required maxLength={160}/></Field>}
      {modal.kind==='categories'&&<Field label={t('Направление *')}><select name="type"><option value="income">{t('Приход')}</option><option value="expense">{t('Расход')}</option></select></Field>}
      {modal.kind==='counterparties'&&<><Field label={t('Тип *')}><select name="kind"><option value="client">{t('Клиент')}</option><option value="supplier">{t('Поставщик')}</option><option value="employee">{t('Сотрудник')}</option><option value="other">{t('Прочее')}</option></select></Field><Field label={t('ИНН')}><input name="taxCode" maxLength={40}/></Field><Field label={t('Контакт')}><input name="contact" maxLength={160}/></Field></>}
      {modal.kind==='cashboxes'&&<><Field label={t('Уникальный код *')}><input name="code" required pattern="[A-Za-z0-9-]+" placeholder="MAIN" maxLength={24}/></Field><Field label={t('Филиал')}><select name="branchId" required defaultValue=""><option value="">{t('Выберите')}</option>{modal.branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></Field><Field label={t('Лимит остатка')}><input name="balanceLimit" type="number" min="0" step="0.01"/></Field><Field label={t('Валюта')}><select name="currencyId">{modal.currencies.map(c=><option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}</select></Field></>}
      {['users','editUser'].includes(modal.kind)&&<><Field label={t('ФИО *')}><input name="fullName" defaultValue={row?.fullName||''} required maxLength={160}/></Field>{modal.kind==='users'&&<><Field label={t('Основной телефон *')} error={errors.phone} errorId="phone-error"><input name="phone" type="tel" placeholder="+992…" required maxLength={20} autoComplete="off" aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone?'phone-error':undefined}/></Field><Field label={t('Дополнительный телефон *')} error={errors.phone2} errorId="phone2-error"><input name="phone2" type="tel" placeholder="+992…" required maxLength={20} autoComplete="off" aria-invalid={Boolean(errors.phone2)} aria-describedby={errors.phone2?'phone2-error':undefined}/></Field><Field label={t('Рабочий email или логин *')}><input name="login" autoCapitalize="none" spellCheck={false} required autoComplete="off" maxLength={80}/></Field><Field label={t('Первоначальный пароль *')}><PasswordInput name="password" autoComplete="new-password" required minLength={10} maxLength={256}/></Field><p className="field-hint">{t('Минимум 10 символов, буквы и цифры. При первом входе сотрудник сменит пароль.')}</p></>}<fieldset className="roles-field"><legend>{t('Роли *')}</legend>{roles.filter(r=>(Object.hasOwn(roleLabels,r.code)||row?.roles.includes(r.code))&&(user.roles.includes('superadmin')||!['admin','superadmin'].includes(r.code))).map(r=><label key={r.code}><input type="checkbox" name="roles" value={r.code} defaultChecked={row?row.roles.includes(r.code):r.code==='cashier'}/>{roleLabels[r.code]||r.name}</label>)}{errors.roles&&<p className="field-error" role="alert">{errors.roles}</p>}</fieldset>{user.roles.includes('superadmin')&&<Field label={t('Ваш пароль для подтверждения')}><PasswordInput name="confirmPassword" autoComplete="current-password" maxLength={256}/></Field>}{user.roles.includes('superadmin')&&<p className="field-hint">{t('Пароль нужен, только если вы назначаете или снимаете роль администратора или супер-администратора.')}</p>}</>}
      {modal.kind==='users'&&<EmployeeOnboardingFields/>}
      {modal.kind==='access'&&<><Field label={t('Сотрудник *')}><select name="userId" required>{modal.users.map(u=><option key={u.id} value={u.id}>{u.fullName}</option>)}</select></Field><Field label={t('Касса *')}><select name="cashboxId" required><option value="">{t('Выберите кассу')}</option>{boxes.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></Field><p className="warning">{t('Сотрудник получит доступ к данным выбранной кассы в пределах своей роли.')}</p></>}
      {modal.kind==='resetPassword'&&<><p className="warning">{t('Сотрудник')} <strong>{row.fullName}</strong> {t('получит одноразовую ссылку и сам задаст новый пароль. Администратор пароль не видит.')}</p><Field label={t('Ваш пароль для подтверждения *')}><PasswordInput name="password" required autoComplete="current-password" maxLength={256}/></Field><Field label={t('Основание *')}><textarea name="reason" required maxLength={500} placeholder={t('Например, обращение сотрудника от')+' '+dateText(today())}/></Field></>}
      {modal.kind==='resetTwoFactor'&&<><p className="warning">{t('Сотрудник')} <strong>{row.fullName}</strong> {t('сможет войти без кода, его сеансы завершатся. Убедитесь, что обращение исходит от самого сотрудника.')}</p><Field label={t('Ваш пароль для подтверждения *')}><PasswordInput name="password" required autoComplete="current-password" maxLength={256}/></Field><Field label={t('Основание *')}><textarea name="reason" required maxLength={500}/></Field></>}
    </form>}
  </Dialog>;
}

const matches=(party,search)=>party.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());

function EmployeeOnboardingFields(){return <>
  <h3>{t('Данные о работе')}</h3>
  <Field label={t('Должность *')}><input name="position" required maxLength={120} autoComplete="off"/></Field>
  <Field label={t('Подразделение')}><input name="department" maxLength={120} autoComplete="off"/></Field>
  <h3>{t('Место проживания')}</h3>
  <p className="field-hint">{t('Адрес и телефоны доступны только администрации и кадровой службе.')}</p>
  <div className="form-row">
    <Field label={t('Город *')}><input name="addressCity" required maxLength={80} autoComplete="off"/></Field>
    <Field label={t('Улица *')}><input name="addressStreet" required maxLength={120} autoComplete="off"/></Field>
    <Field label={t('Дом *')}><input name="addressBuilding" required maxLength={30} autoComplete="off"/></Field>
    <Field label={t('Квартира')}><input name="addressApartment" maxLength={20} autoComplete="off"/></Field>
  </div>
</>}

function ResetLinkResult({result,name}){
  const [copied,setCopied]=useState(false);
  if(result?.delivery==='email')return <p className="auth-status">{t('Ссылка отправлена на рабочую почту сотрудника')} {name}. {t('Действует до')} {new Date(result.expiresAt).toLocaleString()}.</p>;
  const link=result?.link||'';
  return <div><p className="warning">{t('Почта не настроена. Передайте ссылку сотруднику лично; она одноразовая и действует до')} {new Date(result?.expiresAt).toLocaleString()}.</p><p><code className="totp-secret">{link}</code></p><button type="button" className="button secondary small" onClick={async()=>{try{await navigator.clipboard.writeText(link);setCopied(true);}catch{setCopied(false);}}}><Copy size={16} aria-hidden="true"/>{copied?t('Скопировано'):t('Копировать')}</button></div>;
}
