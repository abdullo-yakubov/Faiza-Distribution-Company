import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {LayoutDashboard, UserRound, Refrigerator, Gauge, Landmark, PiggyBank, BadgeCheck, ShoppingCart, Package, Boxes, ClipboardList, Warehouse, Sparkles, Building, FolderTree, ReceiptText, ClipboardCheck, Clock, ArrowLeftRight, HandCoins, FileText, Building2, Truck, Wallet, Handshake, Tags, History,
  UsersRound, Database, Settings, ShieldCheck, LogOut, LockKeyhole, Bell, Search, ArrowLeft, ArrowRight, Sun, Moon, Monitor, ChevronDown, Menu, X, CornerDownLeft,
  ShieldAlert, SearchX, KeyRound, Megaphone, Store, Route, ContactRound, ChartNoAxesCombined, Coins, CheckCheck, CircleDot, RefreshCw, Users, MapPin, FilePen} from './icons.jsx';
import {api} from '../services/api.js';
import {Clock24} from './ClockPopover.jsx';
import {PersonalReminders} from './PersonalReminders.jsx';
import {canSee, erpOnly, homePage} from '../app/access.js';
import {dailyMenu} from '../app/menu.js';
import '../styles/features/shell.css';
import {rolesText, dateTimeText, money} from '../utils/format.js';
import {PasswordInput} from './PasswordInput.jsx';
import {Brand, ProjectNotice} from './ui.jsx';
import {Avatar} from './Avatar.jsx';
import {ProfileDialog} from './ProfileDialog.jsx';
import {setAvatarVersion, useAvatarSrc} from '../hooks/useAvatar.js';
import {t, language, languages, locale, switchLanguage} from '../i18n/index.js';
import {pages} from '../utils/route.js';
import {readKey, settingsKey, loadJson, saveJson, normalizeSettings, unreadItems, pruneRead, groupBySeverity, newUrgent, shouldPlaySound} from '../utils/notifications.js';
import {installAudioUnlock, playNotificationTone} from '../utils/notificationSound.js';

// Разделы меню по направлениям FAIZA V10.
export const navigation = [
  {label: t('Главная'), items: [['workspace', t('Рабочий стол'), UserRound], ['overview', t('Обзор кассы'), LayoutDashboard], ['dashboard', t('Панель показателей'), Gauge], ['activity', t('Моя активность'), Clock]]},
  {label: t('Управление'), items: [
    ['executive', t('Центр руководителя'), ChartNoAxesCombined], ['fincenter', t('Финансовый центр'), Coins], ['approvalcenter', t('Центр согласований'), CheckCheck],
    ['strategy', t('Цели и показатели'), CircleDot], ['processes', t('Бизнес-процессы'), RefreshCw]]},
  {label: t('Организация'), items: [
    ['orgchart', t('Структура компании'), Users], ['branchcenter', t('Управление филиалами'), MapPin], ['accesscenter', t('Роли и доступ'), KeyRound]]},
  {label: t('Финансы'), items: [
    ['operations', t('Операции'), ReceiptText], ['approvals', t('Согласования'), ClipboardCheck], ['shifts', t('Кассовые смены'), Clock],
    ['transfers', t('Переводы'), ArrowLeftRight], ['debts', t('Задолженности'), HandCoins], ['cashboxes', t('Кассы'), Wallet],
    ['banks', t('Банки и счета'), Landmark], ['budgets', t('Бюджеты'), PiggyBank]]},
  {label: t('Торговля'), items: [
    ['counterparties', t('Контрагенты'), Handshake], ['partners', t('Партнёры'), BadgeCheck], ['catalog', t('Бренды и производители'), Tags],
    ['profiles', t('Профили партнёров'), UsersRound], ['purchases', t('Закупки'), ShoppingCart], ['requests', t('Заявки на закупку'), FilePen],
    ['sales', t('Продажи'), Store], ['representatives', t('Торговые представители'), ContactRound]]},
  {label: t('Склад'), items: [
    ['products', t('Товары'), Package], ['stock', t('Остатки и партии'), Boxes], ['stockdocs', t('Складские документы'), ClipboardList],
    ['warehouses', t('Склады'), Warehouse]]},
  {label: t('Аналитика'), items: [['insights', t('AI-аналитика'), Sparkles], ['reports', t('Отчёты'), FileText]]},
  {label: t('Дистрибуция'), items: [['mytrips', t('Мои рейсы'), Truck], ['logistics', t('Логистика'), Route], ['marketing', t('Маркетинг'), Megaphone], ['equipment', t('Торговое оборудование'), Refrigerator]]},
  {label: t('Настройки'), items: [
    ['company', t('О компании'), Building], ['branches', t('Филиалы'), Building2], ['categories', t('Категории'), FolderTree],
    ['users', t('Сотрудники'), UsersRound], ['hr', t('Кадры'), UsersRound], ['audit', t('Журнал аудита'), History], ['backups', t('Резервные копии'), Database],
    ['settings', t('Настройки'), Settings], ['security', t('Безопасность'), ShieldCheck]]}
];
export const titles = Object.fromEntries(navigation.flatMap(group => group.items.map(([id, title]) => [id, title])));
// Страницы вне меню: обмен с 1С открывается из настроек и Ctrl+K, проверка документа — только по ссылке из QR-кода.
const paletteOnly = [['exchange', t('Обмен с 1С'), ArrowLeftRight]];
Object.assign(titles, Object.fromEntries(paletteOnly.map(([id, title]) => [id, title])), {verify: t('Проверка документа')});
const groupOf = Object.fromEntries(navigation.flatMap(group => group.items.map(([id]) => [id, group.label])));
export const iconOf = Object.fromEntries(navigation.flatMap(group => group.items.map(([id, , Icon]) => [id, Icon])));

// Whether «Ещё» is open is remembered per browser.
const moreKey = 'faiza.nav.more';
function readMore() {
  try { return localStorage.getItem(moreKey) === '1'; }
  catch { return false; }
}

export function Sidebar({user, org, page, open, onGo, onClose}) {
  const permitted = navigation.map(group => ({...group, items: group.items.filter(([id]) => canSee(id, user.roles, user.permissions))})).filter(group => group.items.length);
  const daily = dailyMenu(user.roles, user.permissions);
  const dailyItems = daily.map(id => permitted.flatMap(group => group.items).find(item => item[0] === id)).filter(Boolean);
  const rest = permitted.map(group => ({...group, items: group.items.filter(([id]) => !daily.includes(id))})).filter(group => group.items.length);
  const inMore = rest.some(group => group.items.some(([id]) => id === page));
  const navRef = useRef(null);
  const [more, setMore] = useState(readMore);
  // The current page is never hidden: the section opens on arrival without changing the saved choice.
  useLayoutEffect(() => { if (inMore) setMore(true); }, [page, inMore]);
  const toggle = () => setMore(previous => {
    try { localStorage.setItem(moreKey, previous ? '0' : '1'); } catch { /* storage can be unavailable */ }
    return !previous;
  });
  const [selection, setSelection] = useState({top: 0, height: 42, visible: false});
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const active = nav.querySelector('a[aria-current="page"]');
      setSelection(active ? {top: active.offsetTop, height: active.offsetHeight, visible: true} : {top: 0, height: 42, visible: false});
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [page, open, more, user.roles.join(','), daily.join(',')]);
  const link = ([id, label, Icon]) => <a key={id} className={page === id ? 'active' : ''} href={'#/' + id} aria-current={page === id ? 'page' : undefined}
    onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return; e.preventDefault(); onGo(id); }}><span className="fc-nav-icon"><Icon size={18} aria-hidden="true"/></span>{label}</a>;
  const companyClick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return; e.preventDefault(); onGo('company'); };
  return <>
    {open && <button className="menu-scrim" aria-label={t('Закрыть меню')} onClick={onClose}/>}
    <aside className={'sidebar fc-sidebar' + (open ? ' open' : '')} aria-label={t('Основная навигация')}>
      <div className="fc-sidebar-head"><a className="fc-home-link" href="#/company" aria-label={t('О компании')} aria-current={page === 'company' ? 'page' : undefined} onClick={companyClick}><Brand/></a><button className="icon-btn fc-only-mobile" aria-label={t('Закрыть меню')} title={t('Закрыть меню')} onClick={onClose}><X size={20}/></button></div>
      <a className="workspace workspace-link" href="#/company" aria-label={org.name + ': ' + t('О компании')} aria-current={page === 'company' ? 'page' : undefined} onClick={companyClick}><span className="workspace-icon"><Building2 size={18}/></span><div><strong>{org.name}</strong><small>{t('Управление предприятием')}</small></div></a>
      <nav ref={navRef} style={{'--selection-top': selection.top + 'px', '--selection-height': selection.height + 'px', '--selection-visible': selection.visible ? 1 : 0}}><span className="fc-nav-selection" aria-hidden="true"/>
        <div className="nav-group">{dailyItems.map(link)}</div>
        {rest.length > 0 && <div className="nav-group">
          <button type="button" className="nav-label fz-nav-toggle" aria-expanded={more} aria-controls="nav-more" onClick={toggle}>
            <span>{t('Ещё')}</span><ChevronDown size={14} aria-hidden="true"/></button>
          <div id="nav-more" hidden={!more}>
            {rest.map(group => <div key={group.label} role="group" aria-label={group.label}>
              <p className="nav-label nav-sublabel" aria-hidden="true">{group.label}</p>
              {group.items.map(link)}
            </div>)}
          </div>
        </div>}
      </nav>
      <ProjectNotice className="fz-sidebar-notice"/>
    </aside>
  </>;
}


// Меню-кнопка с закрытием по Escape и щелчку снаружи.
function Dropdown({label, title, icon, children, className = '', badge}) {
  const [open, setOpen] = useState(false), ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = e => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [open]);
  return <div className={'fc-menu ' + className} ref={ref}>
    <button type="button" className="fc-menu-trigger" aria-haspopup="true" aria-expanded={open} aria-label={title} title={title} onClick={() => setOpen(v => !v)}>
      {icon}{label}{badge ? <span className="fc-badge-count" aria-hidden="true">{badge}</span> : null}{label && <ChevronDown size={14} aria-hidden="true"/>}
    </button>
    {open && <div className="fc-menu-panel" role="menu" onClick={e => { if (e.target.closest('[data-close]')) setOpen(false); }}>{children}</div>}
  </div>;
}

const noticeTitles = {
  approval_pending: t('Документ ждёт вашего согласования'), transit_incoming: t('Деньги в пути в вашу кассу'), shift_difference_pending: t('Расхождение смены ждёт решения'),
  shift_open_late: t('Смена не закрыта'), cash_limit: t('Превышен лимит кассы'), overdue_settlement: t('Просроченная задолженность'), lot_expiring: t('Истекает срок годности'),
  low_stock: t('Низкий остаток товара'), security_failed_logins: t('Неудачные попытки входа'), security_new_device: t('Вход с нового устройства'),
  backup_problem: t('Резервное копирование'), automation: t('Оповещение системы'),
};
const severityTitles = {urgent: t('Срочные'), warning: t('Важные'), info: t('Информация')};
const browserStorage = () => { try { return window.localStorage; } catch { return null; } };

// Ссылка уведомления — хэш-маршрут вида #/approvals?tab=pending_approval; неизвестная страница игнорируется.
function noticeTarget(link) {
  const [path, query] = String(link || '').replace(/^#\/?/, '').split('?');
  if (!pages.includes(path)) return null;
  return {page: path, extra: Object.fromEntries(new URLSearchParams(query || ''))};
}

// Колокольчик: список по важности, прочитанное и настройки звука хранятся в localStorage по сотруднику.
function Notifications({user, onGo}) {
  const [items, setItems] = useState(null);
  const [read, setRead] = useState(() => loadJson(browserStorage(), readKey(user.id), []));
  const [settings, setSettings] = useState(() => normalizeSettings(loadJson(browserStorage(), settingsKey(user.id), null)));
  const [toast, setToast] = useState(null);
  const seen = useRef(null), readRef = useRef(read), settingsRef = useRef(settings), toastTimer = useRef(null);
  readRef.current = read; settingsRef.current = settings;
  useEffect(() => installAudioUnlock(), []);
  useEffect(() => {
    let active = true;
    const announce = fresh => {
      setToast({count: fresh.length, item: fresh[0]});
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 8000);
      if (shouldPlaySound(settingsRef.current)) playNotificationTone();
    };
    const load = () => {
      if (document.hidden) return;
      api('/notifications', {background: true}).then(list => {
        if (!active) return;
        const next = Array.isArray(list) ? list : [];
        const fresh = newUrgent(seen.current, next, readRef.current);
        seen.current = new Set(next.map(x => x.id));
        setItems(next);
        if (fresh.length) announce(fresh);
      }).catch(() => { if (active && seen.current === null) setItems(null); });
    };
    load();
    const timer = setInterval(load, 60_000);
    document.addEventListener('visibilitychange', load);
    return () => { active = false; clearInterval(timer); clearTimeout(toastTimer.current); document.removeEventListener('visibilitychange', load); };
  }, []);
  useEffect(() => {
    if (!items) return;
    const kept = pruneRead(read, items);
    if (kept.length !== read.length) { setRead(kept); saveJson(browserStorage(), readKey(user.id), kept); }
  }, [items]);
  const markRead = ids => setRead(prev => {
    const next = [...new Set([...prev, ...ids])];
    saveJson(browserStorage(), readKey(user.id), next);
    return next;
  });
  const change = patch => setSettings(prev => {
    const next = normalizeSettings({...prev, ...patch});
    saveJson(browserStorage(), settingsKey(user.id), next);
    return next;
  });
  const unread = items ? unreadItems(items, read) : [];
  const count = unread.length;
  const open = item => {
    markRead([item.id]);
    const target = noticeTarget(item.link);
    if (target) onGo(target.page, target.extra);
  };
  return <>
    <Dropdown className="fc-notifications" title={count ? t('Уведомления') + ': ' + count : t('Уведомления')} icon={<Bell size={19} aria-hidden="true"/>} badge={count || null}>
      <div className="fc-menu-title">{t('Уведомления')}</div>
      {items === null ? <p className="fc-menu-empty">{t('Не удалось загрузить уведомления.')}</p> : !unread.length ? <p className="fc-menu-empty">{t('Новых уведомлений нет.')}</p> : <>
        <button type="button" role="menuitem" className="fc-notice-readall" onClick={() => markRead(unread.map(x => x.id))}>{t('Отметить всё прочитанным')}</button>
        {groupBySeverity(unread).map(group => <div key={group.severity} role="group" aria-label={severityTitles[group.severity]}>
          <div className="fc-notice-group">{severityTitles[group.severity]}</div>
          {group.items.map(item => <button key={item.id} type="button" role="menuitem" data-close className={'fc-notice ' + item.severity} onClick={() => open(item)}>
            <strong>{noticeTitles[item.kind] || t('Уведомление')}</strong>{language === 'ru' && <span>{item.text}</span>}
          </button>)}
        </div>)}
      </>}
      <div className="fc-notice-settings">
        <label><input type="checkbox" checked={settings.sound} onChange={e => change({sound: e.target.checked})}/> {t('Звуковой сигнал для срочных')}</label>
        <label><input type="checkbox" checked={settings.quiet} onChange={e => change({quiet: e.target.checked})}/> {t('Тихие часы')}</label>
        {settings.quiet && <span className="fc-notice-quiet">
          <label>{t('С')} <input type="time" value={settings.from} onChange={e => change({from: e.target.value})}/></label>
          <label>{t('До')} <input type="time" value={settings.to} onChange={e => change({to: e.target.value})}/></label>
        </span>}
      </div>
    </Dropdown>
    <div className="fc-toast-region" aria-live="polite" aria-atomic="true">
      {toast && <div className="fc-toast" role="status">
        <strong>{t('Новое срочное уведомление')}{toast.count > 1 ? ' (' + toast.count + ')' : ''}</strong>
        <span>{noticeTitles[toast.item.kind] || t('Уведомление')}</span>
        <button type="button" onClick={() => setToast(null)} aria-label={t('Закрыть')}>×</button>
      </div>}
    </div>
  </>;
}

export function Header({user, page, route, boxes, theme, onTheme, onGo, onMenu, menuOpen, onLock, lockSupported, onLogout, onSearch, busy}) {
  const box = boxes.find(b => String(b.id) === route.box);
  const [shift, setShift] = useState(null), [openedAt, setOpenedAt] = useState(null);
  useEffect(() => {
    if (!box) { setShift(null); setOpenedAt(null); return; }
    const controller = new AbortController();
    api('/shifts?cashboxId=' + box.id, {signal: controller.signal, background: true})
      .then(list => { const open = Array.isArray(list) ? list.find(s => s.status === 'open') : null; setShift(Array.isArray(list) ? (open ? 'open' : 'closed') : null); setOpenedAt(open?.openedAt || null); }).catch(() => { setShift(null); setOpenedAt(null); });
    return () => controller.abort();
  }, [box?.id, page]);
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  const group = groupOf[page];
  const [profileOpen, setProfileOpen] = useState(false);
  const avatarSrc = useAvatarSrc(user.id);
  useEffect(() => {
    const controller = new AbortController();
    api('/profile', {signal: controller.signal, background: true}).then(p => setAvatarVersion(user.id, p.avatar?.version)).catch(() => {});
    return () => controller.abort();
  }, [user.id]);
  return <header className="topbar fc-topbar">
    <button className="mobile-menu icon-btn" aria-label={t('Открыть меню')} title={t('Открыть меню')} aria-expanded={menuOpen} onClick={onMenu}><Menu size={20}/></button>
    <div className="fc-history" role="group" aria-label={t('История переходов')}>
      <button className="icon-btn" title={t('Назад')} aria-label={t('Назад')} onClick={() => window.history.back()}><ArrowLeft size={18}/></button>
      <button className="icon-btn" title={t('Вперёд')} aria-label={t('Вперёд')} onClick={() => window.history.forward()}><ArrowRight size={18}/></button>
    </div>
    <nav className="fc-breadcrumbs" aria-label={t('Путь к разделу')}><ol>
      <li><a href={'#/' + homePage(user.roles, user.permissions)} onClick={e => { e.preventDefault(); onGo(homePage(user.roles, user.permissions)); }}>{t('Главная')}</a></li>
      {group && page !== 'overview' && <li aria-hidden="true" className="fc-crumb-group">{group}</li>}
      {page !== 'overview' && <li><strong aria-current="page">{titles[page] || t('Страница не найдена')}</strong></li>}
    </ol></nav>
    <button type="button" className="fc-search" onClick={onSearch} aria-label={t('Поиск и команды')} title={t('Поиск и команды (Ctrl+K)')}>
      <Search size={17} aria-hidden="true"/><span>{t('Поиск и команды')}</span><kbd>Ctrl K</kbd>
    </button>
    {box && <div className="fc-context" title={t('Текущая касса и состояние смены')}>
      <Wallet size={16} aria-hidden="true"/><span><strong>{box.name}</strong>{box.branch && <small>{box.branch}</small>}</span>
      {shift && <span className={'fc-shift ' + shift}>{shift === 'open' ? t('Смена открыта') : t('Смена закрыта')}</span>}
    </div>}
    <Clock24 shiftOpenedAt={shift === 'open' ? openedAt : null}/>
    <div className="fc-actions">
      {user.roles.some(role => ['admin', 'superadmin', 'director'].includes(role)) && <PersonalReminders user={user}/>}
      {/* HR alone has no access to /api/notifications: its items come from cash and finance data. */}
      {user.roles.some(role => role !== 'hr') && <Notifications user={user} onGo={onGo}/>}
      <Dropdown className="fc-lang" title={t('Язык интерфейса')} label={<span className="fc-lang-code">{languages.find(l => l.code === language).short}</span>}>
        <div className="fc-menu-title">{t('Язык интерфейса')}</div>
        {languages.map(item => <button key={item.code} type="button" role="menuitemradio" aria-checked={item.code === language} lang={item.code} data-close onClick={() => switchLanguage(item.code)}>{item.label}</button>)}
      </Dropdown>
      <Dropdown className="fc-theme" title={t('Тема оформления')} icon={<ThemeIcon size={18} aria-hidden="true"/>}>
        <div className="fc-menu-title">{t('Тема оформления')}</div>
        {[['light', t('Светлая'), Sun], ['dark', t('Тёмная'), Moon], ['system', t('Как в системе'), Monitor]].map(([id, label, Icon]) =>
          <button key={id} type="button" role="menuitemradio" aria-checked={theme === id} data-close onClick={() => onTheme(id)}><Icon size={16} aria-hidden="true"/>{label}</button>)}
      </Dropdown>
      <Dropdown className="fc-profile" title={t('Профиль сотрудника')} label={<><Avatar name={user.fullName} src={avatarSrc} size={30}/><span className="fc-profile-name">{user.fullName}</span></>}>
        <div className="fc-profile-card"><Avatar name={user.fullName} src={avatarSrc} size={44}/><div><strong>{user.fullName}</strong><small>{rolesText(user.roles)}</small><small>{user.login}</small></div></div>
        <button type="button" role="menuitem" data-close onClick={() => setProfileOpen(true)}><UserRound size={16} aria-hidden="true"/>{t('Мой профиль')}</button>
        <button type="button" role="menuitem" data-close onClick={() => onGo('security')}><ShieldCheck size={16} aria-hidden="true"/>{t('Безопасность')}</button>
        {lockSupported && <button type="button" role="menuitem" data-close onClick={onLock}><LockKeyhole size={16} aria-hidden="true"/>{t('Заблокировать')}<kbd>Ctrl Shift L</kbd></button>}
        <button type="button" role="menuitem" data-close disabled={busy} onClick={onLogout}><LogOut size={16} aria-hidden="true"/>{t('Выйти из системы')}</button>
      </Dropdown>
    </div>
    {/* Portal: the header has backdrop-filter, so position:fixed inside it was relative to the header and the dialog ended up off screen. */}
    {profileOpen && createPortal(<ProfileDialog user={user} onClose={() => setProfileOpen(false)} onActivity={() => { setProfileOpen(false); onGo('activity'); }}/>, document.body)}
  </header>;
}

// Экран блокировки: финансовая часть приложения размонтирована, поэтому суммы не остаются в DOM.
export function LockScreen({user, box, lockedAt, onUnlock, onLogout}) {
  const lockAvatar = useAvatarSrc(user.id);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    const password = new FormData(event.currentTarget).get('password');
    setBusy(true); setError('');
    try { await onUnlock(password); }
    catch (failure) { setError(failure.message); event.target.reset?.(); }
    finally { setBusy(false); }
  };
  return <main className="fc-lock" aria-labelledby="lock-title">
    <section className="fc-lock-card">
      <div className="fc-lock-head"><Brand/><span className="fc-lock-badge"><LockKeyhole size={13} aria-hidden="true"/>{t('Заблокировано')}</span></div>
      <div className="fc-lock-who">
        <Avatar name={user.fullName} src={lockAvatar} size={52}/>
        <div><strong>{user.fullName}</strong><span>{rolesText(user.roles)}</span></div>
      </div>
      <h1 id="lock-title">{t('Рабочее место заблокировано')}</h1>
      <p className="fc-lock-meta">
        {box && <span><Landmark size={14} aria-hidden="true"/>{box.name}</span>}
        <span><Clock size={14} aria-hidden="true"/>{dateTimeText(lockedAt)}</span>
      </p>
      <p className="fc-lock-note"><ShieldCheck size={16} aria-hidden="true"/>{t('Кассовая смена не закрывается. Финансовые данные скрыты до подтверждения личности.')}</p>
      <form onSubmit={submit}>
        <label className="field"><span>{t('Пароль')}</span><PasswordInput name="password" required maxLength={256} autoComplete="current-password" autoFocus/></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary wide" disabled={busy}>{busy ? t('Проверка…') : t('Разблокировать')}<KeyRound size={18} aria-hidden="true"/></button>
      </form>
      <button type="button" className="auth-link" onClick={onLogout}>{t('Выйти и войти под другим сотрудником')}</button>
    </section>
  </main>;
}

// Командное меню Ctrl+K: переход к разделам и частые действия. Ищет только по разделам, доступным роли.
// Серверный поиск: задержка 250 мс, устаревший запрос отменяется, сервер сам ограничивает выдачу доступными кассами.
function useServerSearch(query) {
  const [state, setState] = useState({status: 'idle', data: null});
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setState({status: 'idle', data: null}); return; }
    const controller = new AbortController();
    setState(s => ({...s, status: 'loading'}));
    const timer = setTimeout(() => {
      api('/search?' + new URLSearchParams({q: q.slice(0, 100), limit: 5}), {signal: controller.signal})
        .then(data => setState({status: 'success', data}))
        .catch(error => { if (error.name !== 'AbortError') setState({status: error.status === 404 ? 'unsupported' : 'error', data: null}); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  return state;
}

export function CommandPalette({user, onClose, onGo, actions, onDocument}) {
  const [query, setQuery] = useState(''), [index, setIndex] = useState(0);
  const input = useRef(null);
  const search = useServerSearch(query);
  const items = useMemo(() => {
    const pages = navigation.flatMap(group => group.items.filter(([id]) => canSee(id, user.roles, user.permissions)).map(([id, label, Icon]) => ({id: 'page:' + id, label, hint: group.label, Icon, run: () => onGo(id)})));
    const extra = paletteOnly.filter(([id]) => canSee(id, user.roles, user.permissions)).map(([id, label, Icon]) => ({id: 'page:' + id, label, hint: t('Раздел'), Icon, run: () => onGo(id)}));
    const all = [...actions, ...pages, ...extra];
    const q = query.trim().toLocaleLowerCase();
    const local = q ? all.filter(item => (item.label + ' ' + item.hint).toLocaleLowerCase().includes(q)) : all;
    const d = search.data || {};
    const found = [
      ...(d.operations || []).map(o => ({id: 'op:' + o.id, label: (o.documentNumber || '№' + o.id) + ' · ' + money(o.amount) + ' TJS', hint: o.description || t('Документ'), Icon: ReceiptText, run: () => onDocument?.(o)})),
      ...(d.transfers || []).map(x => ({id: 'tr:' + x.id, label: x.number || t('Перевод') + ' №' + x.id, hint: t('Переводы'), Icon: ArrowLeftRight, run: () => onGo('transfers')})),
      ...(d.shifts || []).map(x => ({id: 'sh:' + x.id, label: x.number || t('Смена') + ' №' + x.id, hint: t('Кассовые смены'), Icon: Clock, run: () => onGo('shifts', {box: String(x.cashboxId || '')})})),
      ...(d.cashboxes || []).map(x => ({id: 'cb:' + x.id, label: x.name, hint: t('Кассы'), Icon: Wallet, run: () => onGo('operations', {box: String(x.id)})})),
      ...(d.counterparties || []).map(x => ({id: 'cp:' + x.id, label: x.name, hint: t('Контрагенты'), Icon: Handshake, run: () => onGo('counterparties', {q: x.name})})),
      ...(d.users || []).map(x => ({id: 'us:' + x.id, label: x.fullName, hint: t('Сотрудники'), Icon: UsersRound, run: () => onGo('users', {q: x.login || x.fullName})}))
    ];
    return [...local, ...found];
  }, [query, user.roles, user.permissions, actions, onGo, search.data, onDocument]);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => { setIndex(0); }, [query]);
  const choose = item => { onClose(); item?.run(); };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndex(i => Math.min(items.length - 1, i + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setIndex(i => Math.max(0, i - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); choose(items[index]); }
  };
  return <div className="modal-backdrop fc-palette-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
    <section className="fc-palette" role="dialog" aria-modal="true" aria-label={t('Поиск и команды')} onKeyDown={key}>
      <div className="fc-palette-input"><Search size={18} aria-hidden="true"/>
        <input ref={input} value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Раздел или действие…')} aria-label={t('Раздел или действие')}
          role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[index] ? 'cmd-' + index : undefined}/>
        <kbd>Esc</kbd></div>
      <ul id="palette-list" role="listbox" className="fc-palette-list">
        {items.map((item, i) => <li key={item.id} id={'cmd-' + i} role="option" aria-selected={i === index} className={i === index ? 'active' : ''}
          onMouseEnter={() => setIndex(i)} onClick={() => choose(item)}><item.Icon size={17} aria-hidden="true"/><span>{item.label}</span><small>{item.hint}</small>{i === index && <CornerDownLeft size={15} aria-hidden="true"/>}</li>)}
        {search.status === 'loading' && <li className="fc-palette-empty" role="status">{t('Поиск в документах…')}</li>}
        {search.status === 'unsupported' && query.trim().length >= 2 && <li className="fc-palette-empty">{t('Поиск по документам на этом сервере недоступен.')}</li>}
        {search.status === 'error' && <li className="fc-palette-empty">{t('Не удалось выполнить поиск.')}</li>}
        {!items.length && search.status !== 'loading' && <li className="fc-palette-empty">{t('Ничего не найдено')}</li>}
      </ul>
    </section>
  </div>;
}

export function StatusPage({code, onHome, onBack}) {
  const forbidden = code === 403;
  const Icon = forbidden ? ShieldAlert : SearchX;
  return <section className="panel fc-status-page" role={forbidden ? 'alert' : undefined}>
    <span className="fc-status-icon" aria-hidden="true"><Icon size={30}/></span>
    <p className="fc-status-code">{code}</p>
    <h2>{forbidden ? t('Раздел недоступен для вашей роли') : t('Страница не найдена')}</h2>
    <p>{forbidden ? t('Если доступ нужен для работы, обратитесь к администратору.') : t('Адрес устарел или введён с ошибкой. Вернитесь на главную или к предыдущей странице.')}</p>
    <div className="row-actions"><button className="button primary" onClick={onHome}>{t('На главную')}</button><button className="button secondary" onClick={onBack}><ArrowLeft size={17} aria-hidden="true"/>{t('Назад')}</button></div>
  </section>;
}

