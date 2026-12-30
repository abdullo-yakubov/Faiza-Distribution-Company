import {useRef, useState} from 'react';
import {t} from '../i18n/index.js';

// Одно изменяющее действие за раз: занятость, ошибки и сообщение об успехе.
export function useTask({closeModal, refresh}) {
  const [busy, setBusy] = useState(false), [busyLabel, setBusyLabel] = useState(''), [formError, setFormError] = useState(''), [actionError, setActionError] = useState(''), [notice, setNotice] = useState('');
  const pending = useRef(false);
  async function task(run, {close = true, message = t('Изменения сохранены'), label = t('Сохранение…'), form = true, reload = true} = {}) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setBusyLabel(label); setFormError(''); setActionError('');
    try {
      const result = await run();
      if (close) closeModal();
      if (message) setNotice(message);
      if (reload) refresh();
      return result;
    }
    catch (error) { (form ? setFormError : setActionError)(error.message); return null; }
    finally { pending.current = false; setBusy(false); setBusyLabel(''); }
  }
  return {task, busy, setBusy, busyLabel, formError, setFormError, actionError, setActionError, notice, setNotice};
}
