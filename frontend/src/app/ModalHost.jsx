import React, {Suspense, lazy} from 'react';
import {Dialog} from '../components/Dialog';
import {ErrorBoundary} from '../components/ErrorBoundary.jsx';
import {PasswordForm} from '../pages/Login';
import {TwoFactorPanel} from '../pages/TwoFactor.jsx';
import {download} from '../services/api.js';
import {t} from '../i18n/index.js';

// Диалоги загружаются при первом открытии и не увеличивают главный файл.
const named = (load, name) => lazy(() => load().then(m => ({default: m[name]})));
const OperationDialog = named(() => import('../components/OperationDialog.jsx'), 'OperationDialog');
const OperationResult = named(() => import('../components/OperationResult.jsx'), 'OperationResult');
const OpenShiftDialog = named(() => import('../components/ShiftDialogs.jsx'), 'OpenShiftDialog');
const CloseShiftDialog = named(() => import('../components/ShiftDialogs.jsx'), 'CloseShiftDialog');

export function ModalHost(props) {
  if (!props.modal) return null;
  // Файл диалога мог не загрузиться (пропала сеть, вышла новая версия): остальное приложение продолжает работать.
  return <ErrorBoundary resetKey={props.modal} fallback={<ModalFailed onClose={() => props.setModal(null)}/>}>
    <Suspense fallback={null}><ModalContent {...props}/></Suspense>
  </ErrorBoundary>;
}

export function ModalFailed({onClose}) {
  const reload = <button type="button" className="button primary" onClick={() => window.location.reload()}>{t('Обновить страницу')}</button>;
  return <Dialog title={t('Окно не открылось')} onClose={onClose} footer={reload}><p role="alert">{t('Проверьте связь и обновите страницу. Сохранённые документы не пропали.')}</p></Dialog>;
}

// Все диалоги приложения по виду modal.kind.
function ModalContent({modal, setModal, user, setUser, refs, route, can, busy, formError, task, setNotice, refresh, openModal, startOperation, saveModal}) {
  const close = () => setModal(null);
  const currency = refs.org.currency;
  const save = (path, name, form = true) => task(() => download(path, name), {close: false, message: t('Файл подготовлен для скачивания'), form, reload: false});
  if (modal.kind === 'password') return <Dialog title={t('Смена пароля')} onClose={close}><PasswordForm onDone={() => { close(); setNotice(t('Пароль изменён. При следующем входе используйте новый пароль.')); }}/></Dialog>;
  if (modal.kind === 'twoFactor') return <Dialog title={t('Двухфакторный вход')} onClose={close}><TwoFactorPanel enabled={user.twoFactorEnabled} onDone={session => { close(); setUser(session ? {...session.user, twoFactorSetupRequired: session.twoFactorSetupRequired} : {...user, twoFactorEnabled: true}); setNotice(session ? t('Двухфакторный вход отключён.') : t('Двухфакторный вход включён.')); }}/></Dialog>;
  if (modal.kind === 'openShift' || modal.kind === 'closeShift') {
    const Shift = modal.kind === 'openShift' ? OpenShiftDialog : CloseShiftDialog;
    const done = () => { close(); setNotice(modal.kind === 'openShift' ? t('Смена открыта') : t('Смена закрыта')); refresh(); };
    return <Shift key={modal.key} box={modal.box} currency={currency} onClose={close} onDone={done}/>;
  }
  if (modal.kind === 'result') {
    const {operation, posted} = modal;
    return <OperationResult operation={operation} currency={currency} posted={posted} onClose={close}
      onPrint={() => save('/operations/' + operation.id + '/document.pdf', 'Faiza-' + operation.id + '.pdf', false)}
      onAnother={() => startOperation(operation.type, null, String(operation.cashboxId || route.box))}/>;
  }
  return <OperationDialog key={modal.key + ':' + modal.kind} modal={modal} boxes={refs.boxes} currency={currency} user={user} roles={refs.roles} financeWrite={can.writeDocuments} busy={busy} error={formError}
    onClose={() => !busy && close()} onSave={saveModal} onModal={openModal} onDownload={(path, name) => save(path, name)}/>;
}
