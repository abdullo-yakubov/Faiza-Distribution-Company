import React,{Suspense,useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowUpRight,ArrowDownLeft,X,Check,ArrowLeftRight,Clock,LockKeyhole,Sun,Moon} from '../components/icons.jsx';
import {api,setToken,restoreSession,download} from '../services/api.js';
import {usePageData} from '../hooks/usePageData.js';
import {useRoute} from '../hooks/useRoute.js';
import {useWorkplaceLock} from '../hooks/useWorkplace.js';
import {useActivityPulse} from '../hooks/useActivityPulse.js';
import {clearAvatars} from '../hooks/useAvatar.js';
import {operationParams} from '../utils/route.js';
import {canSee,abilities,homePage,erpOnly} from './access.js';
import {landingPage,startView} from './landing.js';
import {loadPage} from './loadPage.js';
import {useReferenceData} from './useReferenceData.js';
import {useTask} from './useTask.js';
import {documentActions} from './documentActions.js';
import {selfLoading} from './pageTable.jsx';
import {PageHeading} from './PageHeading.jsx';
import {PageContent} from './PageContent.jsx';
import {ModalHost} from './ModalHost.jsx';
import {RoleFocus} from '../components/RoleFocus.jsx';
import {Brand,APP_VERSION} from '../components/ui';
import {PageState} from '../components/PageState';
import {ErrorBoundary} from '../components/ErrorBoundary';
import {Sidebar,Header,LockScreen,CommandPalette,StatusPage} from '../components/Shell.jsx';
import {FinanceFilters} from '../components/FinancePanels';
import {OperationFilters} from '../components/OperationsTable';
import {Login,PasswordChange} from '../pages/Login';
import {TwoFactorRequired} from '../pages/TwoFactor.jsx';
import {AuditFilters} from '../components/AuditFilters';
import {t} from '../i18n/index.js';
import {Loading} from '../components/PageParts.jsx';
import '../styles/features/shell.css';

const noFilters={q:'',type:'',status:'',categoryId:'',counterpartyId:'',tab:''};

export default function App(){
  const [user,setUser]=useState(null),[boot,setBoot]=useState(true),[route,navigate]=useRoute();
  const [revision,setRevision]=useState(0),[modal,setModal]=useState(null),[mobile,setMobile]=useState(false),[palette,setPalette]=useState(false),[theme,setTheme]=useState(()=>localStorage.getItem('faiza-theme')||'system');
  const refresh=()=>setRevision(v=>v+1);
  const {task,busy,setBusy,busyLabel,formError,setFormError,actionError,setActionError,notice,setNotice}=useTask({closeModal:()=>setModal(null),refresh});
  const roles=user?.roles||[];
  const [separated,setSeparated]=useState(false);
  // Кому уже выбрана стартовая страница и кто входил до этого.
  const [landed,setLanded]=useState(null),previousUser=useRef(null);
  const enabled=Boolean(user&&!user.mustChangePassword&&!user.twoFactorSetupRequired);
  const signIn=useCallback(()=>{setToken(null);clearAvatars();setUser(null);setModal(null);setLanded(null);},[]);
  const lock=useWorkplaceLock({enabled,onRevoked:signIn});
  const active=enabled&&!lock.locked;
  useActivityPulse(active, route.page);
  // F-016: эффективные права с сервера (GET /api/auth/permissions); до ответа — локальная матрица ролей.
  const serverPermissions=usePageData('permissions:'+user?.id+':'+roles.join(','),signal=>api('/auth/permissions',{signal}),active);
  const permissions=serverPermissions.status==='success'?serverPermissions.data:null;
  const can=abilities(roles,separated,permissions);
  const canWrite=can.writeDocuments;
  const viewer=useMemo(()=>user&&{...user,permissions},[user,permissions]);
  useEffect(()=>{let alive=true;restoreSession().then(u=>alive&&setUser(u)).catch(()=>{}).finally(()=>alive&&setBoot(false));return()=>{alive=false;};},[]);
  useEffect(()=>{
    const system=window.matchMedia('(prefers-color-scheme: dark)');
    const apply=()=>{document.documentElement.dataset.theme=theme==='system'?(system.matches?'dark':'light'):theme;};
    apply();localStorage.setItem('faiza-theme',theme);
    system.addEventListener('change',apply);
    return()=>system.removeEventListener('change',apply);
  },[theme]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),6000);return()=>clearTimeout(timer);},[notice]);
  useEffect(()=>{setActionError('');setMobile(false);setModal(null);setPalette(false);},[route.page]);
  useEffect(()=>{
    if(!mobile)return;
    const overflow=document.body.style.overflow,previous=document.activeElement;
    document.body.style.overflow='hidden';document.querySelector('.sidebar a.active')?.focus();
    const close=e=>{if(e.key==='Escape')setMobile(false);};document.addEventListener('keydown',close);
    return()=>{document.body.style.overflow=overflow;document.removeEventListener('keydown',close);if(previous?.isConnected)previous.focus();};
  },[mobile]);
  // Горячие клавиши: Ctrl+K — поиск и команды, Ctrl+Shift+L — блокировка рабочего места.
  useEffect(()=>{
    if(!active)return;
    const key=e=>{
      if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='k'){e.preventDefault();setPalette(v=>!v);}
      if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='l'&&lock.supported){e.preventDefault();lock.lock();}
    };
    document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);
  },[active,lock.supported,lock.lock]);
  // Незаполненный документ не теряется молча при закрытии вкладки.
  useEffect(()=>{
    if(!modal||!['operation','cashboxes','users','counterparties','categories'].includes(modal.kind))return;
    const warn=e=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
  },[modal]);
  // Стартовая страница выбирается один раз после входа или перезагрузки, когда сервер ответил про права.
  useLayoutEffect(()=>{
    if(!active||landed===user.id||!['success','error'].includes(serverPermissions.status))return;
    const userChanged=Boolean(previousUser.current&&previousUser.current!==user.id);
    const target=landingPage({page:route.page,roles:user.roles,permissions,userChanged});
    if(target)navigate({page:target,box:'',index:1,...noFilters},{replace:true});
    previousUser.current=user.id;setLanded(user.id);
  },[active,landed,user?.id,serverPermissions.status]);
  const {resources,refs}=useReferenceData({user,roles,can,enabled:active,revision,route,navigate,onSeparated:setSeparated});
  const view=startView(roles),classicOverview=view==='analytics'||route.tab==='analytics';
  const allowed=route.page!=='notfound'&&canSee(route.page,roles,permissions);
  const key=JSON.stringify({route,user:user?.id,revision,ready:resources.status});
  const page=usePageData(key,signal=>loadPage({route,allowed,refs,classicOverview,selfLoading,signal}),active&&resources.status==='success');
  const state=resources.status!=='success'?resources:page;
  const body=page.data;
  const change=useCallback((changes,options={replace:true})=>navigate(changes,options),[navigate]);
  const go=useCallback((target,extra={})=>navigate({page:target,index:1,...noFilters,...extra}),[navigate]);
  const {openModal,startOperation,details,saveModal}=documentActions({modal,setModal,task,refs,route,setFormError,setActionError,setNotice});
  async function exportFile(format){
    const params=route.page==='operations'?operationParams(route):new URLSearchParams({cashboxId:route.box,from:route.from,to:route.to});
    if(route.page==='operations'&&!route.status)params.set('status','all');
    await task(()=>download('/reports/cash.'+format+'?'+params,'Faiza-Cash.'+format),{close:false,message:t('Файл подготовлен для скачивания'),label:t('Подготовка файла…'),form:false,reload:false});
  }
  async function addDirectory(){if(route.page==='cashboxes'){try{const [currencies,branches]=await Promise.all([api('/currencies'),api('/branches?active=true')]);openModal({kind:'cashboxes',currencies,branches});}catch(e){setActionError(e.message);}}else openModal({kind:route.page});}
  const resetFilters=()=>change({q:'',type:'',status:'',categoryId:'',counterpartyId:'',sort:'date_desc',index:1});
  // После явного выхода адрес прежнего сотрудника не достаётся следующему, даже после перезагрузки.
  const logout=()=>task(async()=>{try{await api('/auth/logout',{method:'POST'});}finally{lock.broadcastLogout();signIn();navigate({page:'overview',box:'',...noFilters},{replace:true});}},{message:'',form:false});
  const writable=resources.status==='success'&&refs.boxes.some(b=>b.active);
  const actions=useMemo(()=>[
    ...(canWrite&&writable?[{id:'act:income',label:t('Новый приход'),hint:t('Действие'),Icon:ArrowDownLeft,run:()=>{go('operations');setTimeout(()=>startOperation('income'),200);}},
      {id:'act:expense',label:t('Новый расход'),hint:t('Действие'),Icon:ArrowUpRight,run:()=>{go('operations');setTimeout(()=>startOperation('expense'),200);}},
      {id:'act:transfer',label:t('Межкассовый перевод'),hint:t('Действие'),Icon:ArrowLeftRight,run:()=>go('transfers')},
      {id:'act:shift',label:t('Открыть или закрыть смену'),hint:t('Действие'),Icon:Clock,run:()=>go('shifts')}]:[]),
    ...(lock.supported?[{id:'act:lock',label:t('Заблокировать рабочее место'),hint:'Ctrl Shift L',Icon:LockKeyhole,run:()=>lock.lock()}]:[]),
    {id:'act:theme',label:theme==='dark'?t('Светлая тема'):t('Тёмная тема'),hint:t('Оформление'),Icon:theme==='dark'?Sun:Moon,run:()=>setTheme(v=>v==='dark'?'light':'dark')}
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ],[canWrite,writable,lock.supported,theme,route.box,refs.categories,refs.parties]);
  const splash=<div className="splash"><Brand/><span className="loader"/>{t('Восстановление сеанса…')}</div>;
  if(boot)return splash;
  if(!user)return <Login onLogin={u=>{setUser(u);refresh();}}/>;
  if(user.mustChangePassword)return <PasswordChange onDone={()=>setUser({...user,mustChangePassword:false})}/>;
  if(user.twoFactorSetupRequired)return <TwoFactorRequired onLogout={logout} onDone={()=>setUser({...user,twoFactorSetupRequired:false,twoFactorEnabled:true})}/>;
  const currentBox=refs.boxes.find(b=>String(b.id)===route.box);
  if(lock.locked)return <LockScreen user={user} box={currentBox} lockedAt={lock.lockedAt} onUnlock={async password=>{await lock.unlock(password);refresh();}} onLogout={logout}/>;
  // До выбора стартовой страницы разделы не рисуются, поэтому 403 не мелькает.
  if(landed!==user.id)return splash;
  const errorCode=state.status==='error'?state.error?.code:'';
  const statusPage=errorCode==='forbidden_page'?403:errorCode==='not_found_page'?404:0;
  const home=()=>go(homePage(roles,permissions));
  const ready=allowed&&resources.status==='success';
  return <div className="app-shell">
    <a className="skip-link" href="#main-title" onClick={e=>{e.preventDefault();document.getElementById('main-title')?.focus();}}>{t('Перейти к содержимому')}</a>
    <Sidebar user={viewer} org={refs.org} page={route.page} open={mobile} onGo={go} onClose={()=>setMobile(false)}/>
    <main><Header user={viewer} page={route.page} route={route} boxes={refs.boxes} theme={theme} onTheme={setTheme} onGo={go} onMenu={()=>setMobile(v=>!v)} menuOpen={mobile}
      onLock={lock.lock} lockSupported={lock.supported===true} onLogout={logout} onSearch={()=>setPalette(true)} busy={busy}/>
    <div className="content page-enter" key={route.page}>
    <PageHeading route={route} statusPage={statusPage} view={view} classicOverview={classicOverview} ready={resources.status==='success'} user={user} box={currentBox} can={can} busy={busy} writable={writable} onStart={startOperation} onAdd={addDirectory} go={go}/>
    {!statusPage&&(route.page==='overview'&&classicOverview||(erpOnly(roles)&&route.page===homePage(roles,permissions)))&&<RoleFocus roles={roles} permissions={permissions} onGo={go}/>}
    {actionError&&<div className="error" role="alert"><span>{actionError}</span><button className="icon-btn" title={t('Закрыть сообщение')} aria-label={t('Закрыть сообщение')} onClick={()=>setActionError('')}><X size={18}/></button></div>}
    {notice&&<div role="status" className="toast"><Check size={20}/><span>{notice}</span><button aria-label={t('Закрыть уведомление')} title={t('Закрыть уведомление')} onClick={()=>setNotice('')}><X size={18}/></button></div>}
    {busyLabel&&<div className="action-progress" role="status">{busyLabel}</div>}
    {ready&&(route.page==='overview'&&classicOverview||['operations','reports'].includes(route.page))&&<FinanceFilters route={route} boxes={refs.boxes} onChange={change} onRefresh={refresh}/>}
    {ready&&route.page==='operations'&&<section className="panel filters-panel"><OperationFilters route={route} categories={refs.categories} parties={refs.parties} onChange={change} onReset={resetFilters}/></section>}
    {ready&&route.page==='users'&&<div className="table-filters"><label className="search-label">{t('Поиск сотрудников')}<input value={route.q} onChange={e=>change({q:e.target.value,index:1})} placeholder={t('Имя или логин')}/></label></div>}
    {ready&&['categories','counterparties'].includes(route.page)&&<div className="table-filters"><label className="search-label">{t('Поиск по названию')}<input value={route.q} onChange={e=>change({q:e.target.value,index:1})} placeholder={t('Введите название')}/></label></div>}
    {ready&&route.page==='audit'&&<AuditFilters route={route} options={refs.auditOptions} onChange={change}/>}
    <ErrorBoundary resetKey={route.page+':'+revision} onRetry={refresh} onHome={home}>{statusPage?<StatusPage code={statusPage} onHome={home} onBack={()=>window.history.back()}/>:<PageState state={state} onRetry={refresh} onLogin={signIn}><Suspense fallback={<Loading/>}>
      <PageContent route={route} body={body} resources={resources} refs={refs} user={user} viewer={viewer} roles={roles} permissions={permissions} can={can} view={view} classicOverview={classicOverview} revision={revision} busy={busy}
        go={go} change={change} refresh={refresh} task={task} setUser={setUser} setBusy={setBusy} setNotice={setNotice} setActionError={setActionError} openModal={openModal} startOperation={startOperation} details={details}
        onShift={(kind,box)=>openModal({kind,box})} exportFile={exportFile}/>
    </Suspense></PageState>}</ErrorBoundary><footer className="page-footer"><span>FAIZA Distribution Company · Enterprise Management System · v{APP_VERSION}</span><span>{t('Независимый дипломный проект. Не является официальной системой компании.')}</span></footer></div></main>
    {palette&&<CommandPalette user={viewer} onClose={()=>setPalette(false)} onGo={go} actions={actions} onDocument={details}/>}
    <ModalHost modal={modal} setModal={setModal} user={user} setUser={setUser} refs={refs} route={route} can={can} busy={busy} formError={formError} task={task} setNotice={setNotice} refresh={refresh} openModal={openModal} startOperation={startOperation} saveModal={saveModal}/>
  </div>;
}
