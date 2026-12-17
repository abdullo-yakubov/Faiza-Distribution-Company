// Driver workspace, designed for a phone first.
import React, {useState} from 'react';
import {Module, Resource, Status, FormDialog} from '../../components/kit.jsx';
import {Empty, Field} from '../../components/ui.jsx';
import {api} from '../../services/api.js';
import {dateText} from '../../utils/format.js';
import {t} from '../../i18n/index.js';

const nextStep = {
  planned: ['loading', t('Начать загрузку')],
  loading: ['in_progress', t('Выехать в рейс')],
  in_progress: ['completed', t('Завершить рейс')],
};

function StatusDialog({trip, onClose, onDone}) {
  const [target, label] = nextStep[trip.status];
  const [odometer, setOdometer] = useState('');
  const [note, setNote] = useState('');
  return <FormDialog title={label} submitLabel={label} onClose={onClose} onSubmit={async () => {
    await api(`/distribution/my-trips/${trip.id}/status`, {method: 'POST', body: {status: target, odometer: odometer ? Number(odometer) : null, note: note.trim() || null}});
    onDone();
  }}>
    <p>{trip.number} · {trip.route}</p>
    {target !== 'loading' && <Field label={t('Показания одометра, км')}><input type="number" inputMode="numeric" min={trip.startOdometer || 0} required value={odometer} onChange={e => setOdometer(e.target.value)}/></Field>}
    <Field label={t('Комментарий')}><textarea maxLength={500} value={note} onChange={e => setNote(e.target.value)}/></Field>
  </FormDialog>;
}

function DeliverDialog({trip, shipment, onClose, onDone}) {
  const [receivedByName, setName] = useState('');
  const [note, setNote] = useState('');
  return <FormDialog title={t('Подтвердить доставку')} submitLabel={t('Доставлено')} onClose={onClose} onSubmit={async () => {
    await api(`/distribution/my-trips/${trip.id}/shipments/${shipment.id}/deliver`, {method: 'POST', body: {receivedByName: receivedByName.trim(), note: note.trim() || null}});
    onDone();
  }}>
    <p>{shipment.number} · {shipment.customer}</p>
    <Field label={t('Кто принял товар')}><input required minLength={2} maxLength={160} autoComplete="off" value={receivedByName} onChange={e => setName(e.target.value)}/></Field>
    <Field label={t('Комментарий')}><textarea maxLength={500} value={note} onChange={e => setNote(e.target.value)}/></Field>
  </FormDialog>;
}

export default function MyTrips() {
  const [dialog, setDialog] = useState(null);
  return <Module>
    <Resource source="/distribution/my-trips">{(trips, reload) => <>
      {!trips.length && <Empty text={t('Назначенных рейсов нет.')}/>}
      <div className="fz-columns">{trips.map(trip => <article key={trip.id} className="panel fz-trip" aria-label={trip.number}>
        <header><div><h2>{trip.number}</h2><small className="muted">{dateText(trip.date)} · {trip.vehicle}</small></div><Status status={trip.status}/></header>
        {trip.route && <p>{trip.route}</p>}
        {trip.note && <p className="muted">{trip.note}</p>}
        {trip.shipments.map(s => <div key={s.id} className="fz-stop">
          <strong>{s.customer}</strong>
          {s.contact && <span>{s.contact}</span>}
          <small className="muted">{s.number} · {s.weightKg} {t('кг')}{s.note ? ' · ' + s.note : ''}</small>
          {s.status === 'delivered'
            ? <small>{t('Принял:')} {s.receivedByName}</small>
            : trip.status === 'in_progress' && <button type="button" className="button secondary" onClick={() => setDialog({trip, shipment: s})}>{t('Подтвердить доставку')}</button>}
        </div>)}
        {nextStep[trip.status] && <button type="button" className="button primary" onClick={() => setDialog({trip})}>{nextStep[trip.status][1]}</button>}
      </article>)}</div>
      {dialog && (dialog.shipment
        ? <DeliverDialog {...dialog} onClose={() => setDialog(null)} onDone={reload}/>
        : <StatusDialog trip={dialog.trip} onClose={() => setDialog(null)} onDone={reload}/>)}
    </>}</Resource>
  </Module>;
}
