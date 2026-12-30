import {api} from '../services/api.js';
import {modalRequest, saveAndPost, successMessage} from './requests.js';
import {t} from '../i18n/index.js';

const followUp = ['operation', 'confirm', 'reverse', 'submit'];

// Открытие и отправка общих диалогов: документы кассы и справочники.
export function documentActions({modal, setModal, task, refs, route, setFormError, setActionError, setNotice}) {
  function openModal(value) { setFormError(''); setModal({...value, key: value.key || crypto.randomUUID()}); }
  const card = row => openModal({kind: 'details', row, categories: refs.categories, parties: refs.parties});
  function startOperation(type, row = null, box = route.box) { openModal({kind: 'operation', type, row, box, categories: refs.categories, parties: refs.parties}); }
  async function details(row) {
    const result = await task(() => api('/operations/' + row.id), {close: false, message: '', label: t('Загрузка документа…'), form: false, reload: false});
    if (result) card(result);
  }
  async function postNow(request) {
    const outcome = await task(() => saveAndPost((path, options) => api(path, options), request), {close: false, message: ''});
    if (!outcome) return;
    const {operation, posted, error} = outcome;
    if (posted) { openModal({kind: 'result', operation, posted}); return; }
    if (!error) setNotice(operation.requiresApproval ? t('Черновик сохранён. Теперь отправьте его на согласование.') : successMessage('operation'));
    try {
      card(await api('/operations/' + operation.id));
      if (error) setFormError(error.message);
    } catch (failure) {
      // Форму закрываем: черновик уже есть, повторная отправка не должна создать второй.
      setModal(null); setActionError((error || failure).message);
    }
  }
  async function saveModal(data) {
    const m = modal, request = modalRequest(m, data);
    if (m.kind === 'operation' && data.postNow) return postNow(request);
    const result = await task(() => api(request.path, {method: request.method, body: request.body}), {close: ![...followUp, 'resetPassword'].includes(m.kind), message: successMessage(m.kind)});
    if (result && m.kind === 'resetPassword') { openModal({kind: 'resetLinkResult', row: m.row, result}); return; }
    if (result && followUp.includes(m.kind)) {
      try { card(await api('/operations/' + result.id)); }
      catch (e) { setFormError(e.message); }
    }
  }
  return {openModal, startOperation, details, saveModal};
}
