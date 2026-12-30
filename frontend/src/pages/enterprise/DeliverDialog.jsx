import React from 'react';
import {EnterpriseAction} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {t} from '../../i18n/index.js';

// Подтверждение доставки: логист или водитель фиксирует, кто принял товар.
export function DeliverDialog({shipment, onClose, onSaved}) {
  return <EnterpriseAction title={t('Подтвердить доставку')} path={'/distribution/shipments/' + shipment.id + '/deliver'}
    onClose={onClose} onSaved={onSaved} serialize={values => ({receivedByName: values.receivedByName, note: values.note || null})}>
    <p>{shipment.number}</p>
    <Field label={t('Кто принял товар')}><input name="receivedByName" required maxLength={120} autoComplete="off"/></Field>
    <Field label={t('Примечание')}><textarea name="note" maxLength={500}/></Field>
  </EnterpriseAction>;
}
