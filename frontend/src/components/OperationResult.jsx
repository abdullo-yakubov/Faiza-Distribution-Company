import React, {useEffect, useRef} from 'react';
import {Dialog} from './Dialog';
import {money} from '../utils/format.js';
import {t} from '../i18n/index.js';
import '../styles/features/cashier.css';

export function OperationResult({operation, currency, posted, onPrint, onAnother, onClose}) {
  const another = useRef(null);
  useEffect(() => {another.current?.focus();}, []);
  const income = operation.type === 'income';
  const title = !posted ? t('Черновик сохранён') : income ? t('Приход проведён') : t('Расход проведён');
  return <Dialog title={title} onClose={onClose} footer={<>
    <button type="button" className="button secondary" onClick={onClose}>{t('Закрыть')}</button>
    {posted && <button type="button" className="button secondary" onClick={onPrint}>{t('Печать')}</button>}
    <button type="button" className="button primary" ref={another} onClick={onAnother}>{t('Ещё один')}</button>
  </>}>
    <div className="cashier-result" role="status">
      <p className="cashier-result-number">{operation.documentNumber || t('Черновик №') + operation.id}</p>
      <p className={'cashier-result-amount ' + (income ? 'is-income' : 'is-expense')}>{income ? '+' : '−'} {money(operation.amount)} <small>{currency}</small></p>
      {!posted && <p className="form-hint">{t('Остаток не изменится, пока документ не проведён.')}</p>}
    </div>
  </Dialog>;
}
