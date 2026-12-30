import React, {useEffect, useState} from 'react';
import {api} from '../services/api.js';
import {t} from '../i18n/index.js';
import {dateText, dateTimeText, money} from '../utils/format.js';
import {PageState} from '../components/PageState.jsx';
import {Empty} from '../components/ui.jsx';
import {CheckCheck, Eye, FilePen, RotateCcw, SearchX, TriangleAlert} from '../components/icons.jsx';
import '../styles/features/verify.css';

// Статус различается цветом, значком и словом. Сторнированный документ остаётся «posted» в базе,
// поэтому сторно определяется по номеру сторнирующего документа.
function verdict(data) {
  if (data.reversedByNumber || data.status === 'reversed') return {tone: 'danger', Icon: RotateCcw, word: t('Сторнирован'),
    note: t('Документ отменён сторно и больше не действует.')};
  if (data.status !== 'posted') return {tone: 'warning', Icon: FilePen, word: t('Не проведён'),
    note: t('Документ не проведён: движение денег по нему не подтверждено.')};
  return {tone: 'success', Icon: CheckCheck, word: t('Проведён'), note: t('Документ проведён в кассовом журнале.')};
}

const validId = value => /^[1-9]\d{0,17}$/.test(String(value ?? ''));

export function VerifyPage({documentId, currency, onOpen}) {
  const [state, setState] = useState({status: 'loading'});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!validId(documentId)) { setState({status: 'missing'}); return undefined; }
    const controller = new AbortController();
    setState({status: 'loading'});
    api('/operations/' + documentId + '/verification', {signal: controller.signal})
      .then(data => { if (!controller.signal.aborted) setState({status: 'ready', data}); })
      .catch(error => {
        if (controller.signal.aborted) return;
        // Чужой и отсутствующий документ показываются одинаково, чтобы не раскрывать существование.
        setState(error.status === 403 || error.status === 404 ? {status: 'missing'} : {status: 'error', error});
      });
    return () => controller.abort();
  }, [documentId, attempt]);

  if (state.status === 'missing') return <section className="panel verify-card tone-danger" role="alert">
    <Empty icon={<SearchX size={40} aria-hidden="true"/>} text={t('Документ не найден или нет доступа. Проверьте код на бумаге или обратитесь к бухгалтеру.')}/>
  </section>;

  return <PageState state={state} onRetry={() => setAttempt(value => value + 1)} onLogin={() => window.location.reload()}>
    {state.status === 'ready' && <Result data={state.data} currency={currency} onOpen={onOpen}/>}
  </PageState>;
}

function Result({data, currency, onOpen}) {
  const {tone, Icon, word, note} = verdict(data);
  return <section className={'panel verify-card tone-' + tone} aria-labelledby="verify-status">
    <div className="verify-status" role="status">
      <Icon size={32} aria-hidden="true"/>
      <div><h2 id="verify-status">{word}</h2><p>{note}</p></div>
    </div>
    {data.reversedByNumber && <p className="verify-extra">{t('Номер сторнирующего документа:')} <strong>{data.reversedByNumber}</strong></p>}
    {data.isReversal && <p className="verify-extra">{t('Это сторнирующий документ: он отменяет другую операцию.')}</p>}
    <dl className="verify-facts">
      <div><dt>{t('Номер документа')}</dt><dd>{data.documentNumber || t('Номер ещё не присвоен')}</dd></div>
      <div><dt>{t('Дата')}</dt><dd>{dateText(data.date)}</dd></div>
      <div className="verify-amount"><dt>{data.type === 'income' ? t('Сумма прихода') : t('Сумма расхода')}</dt><dd>{money(data.amount)} {currency}</dd></div>
    </dl>
    <p className="verify-meta">{t('Касса')}: {data.cashbox?.name} ({data.cashbox?.code})</p>
    {data.postedAt && <p className="verify-meta">{t('Время проведения')}: {dateTimeText(data.postedAt)}</p>}
    <p className="verify-compare">
      <TriangleAlert size={20} aria-hidden="true"/>
      <span>{t('Сравните номер, дату и сумму с бумажным документом. Система показывает только данные учёта и не проверяет сам бумажный бланк.')}</span>
    </p>
    {onOpen && <button type="button" className="button primary" onClick={() => onOpen({id: data.id})}>
      <Eye size={18} aria-hidden="true"/>{t('Открыть документ')}
    </button>}
  </section>;
}
