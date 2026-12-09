import React from 'react';
import {Dialog} from './Dialog.jsx';
import {HrCard} from './HrCard.jsx';
import {t} from '../i18n/index.js';

// «Моя карточка»: собственная кадровая карточка сотрудника, только чтение.
export function MyCardDialog({onClose}) {
  return <Dialog title={t('Моя карточка')} onClose={onClose} footer={<button type="button" className="button secondary" onClick={onClose}>{t('Закрыть')}</button>}>
    <HrCard self/>
  </Dialog>;
}
