import React, {useEffect, useId, useState} from 'react';
import {api} from '../services/api.js';
import {t} from '../i18n/index.js';
import {today} from '../utils/format.js';

const currentYear = Number(today().slice(0, 4));
const statusLabels = {missing: t('Пропуск'), duplicate: t('Дубль'), beyond_counter: t('Сверх счётчика'), unparsed: t('Неверный формат номера'), draft: t('Черновик'), pending_approval: t('На согласовании'), rejected: t('Отклонён')};

export function DocumentNumbering({boxes = []}) {
  const branches = [...new Map(boxes.map(box => [String(box.branchId ?? ''), box.branch || t('Без филиала')])).entries()];
  const [branch, setBranch] = useState('');
  const available = boxes.filter(box => !branch || String(box.branchId ?? '') === branch);
  const [cashboxId, setCashboxId] = useState('');
  const [year, setYear] = useState(currentYear);
  const [state, setState] = useState({status: 'idle'});
  const id = useId();
  useEffect(() => { if (cashboxId && !available.some(box => String(box.id) === cashboxId)) setCashboxId(''); }, [branch, boxes]);
  useEffect(() => {
    if (!cashboxId) { setState({status: 'idle'}); return; }
    const controller = new AbortController();
    setState({status: 'loading'});
    api('/reports/document-numbering?cashboxId=' + encodeURIComponent(cashboxId) + '&year=' + year, {signal: controller.signal})
      .then(data => setState({status: 'success', data}))
      .catch(error => { if (error.name !== 'AbortError') setState({status: 'error', error}); });
    return () => controller.abort();
  }, [cashboxId, year]);
  const report = state.data;
  function exportCsv() {
    if (!report) return;
    const safe = value => {
      let cell = String(value ?? '');
      if (/^[\s\u0000-\u001f]*[=+\-@]/.test(cell)) cell = "'" + cell;
      return '"' + cell.replaceAll('"', '""') + '"';
    };
    const rows = [[t('Касса'), t('Год'), t('Вид'), t('Номер'), t('Состояние'), t('Пояснение'), t('Документы')]];
    for (const sequence of report.sequences) {
      rows.push([report.cashbox.name, report.year, sequence.kind, '', t('Выдано') + ': ' + sequence.issued, t('Пропуски') + ': ' + sequence.gaps + '; ' + t('Дубли') + ': ' + sequence.duplicates, '']);
      for (const row of sequence.anomalies) rows.push([report.cashbox.name, report.year, sequence.kind, row.number || '', statusLabels[row.state] || row.state, row.explanation, row.documentNumbers.join(', ')]);
    }
    const blob = new Blob(['\uFEFF' + rows.map(row => row.map(safe).join(';')).join('\r\n')], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = `Faiza-Numbering-${cashboxId}-${year}.csv`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="panel"><div className="panel-heading"><div><h2>{t('Сверка нумерации ПКО и РКО')}</h2><p>{t('Проверка выданных номеров по кассе и году. Черновики не получают номер.')}</p></div><button className="button secondary" onClick={exportCsv} disabled={!report}>{t('Скачать сверку CSV')}</button></div>
    <div className="form-row document-numbering-filters">
      <label className="field"><span id={id + 'branch'}>{t('Филиал')}</span><select aria-labelledby={id + 'branch'} value={branch} onChange={event => { setBranch(event.target.value); setCashboxId(''); }}><option value="">{t('Все филиалы')}</option>{branches.filter(([id]) => id).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label className="field"><span id={id + 'box'}>{t('Касса')}</span><select aria-labelledby={id + 'box'} value={cashboxId} onChange={event => setCashboxId(event.target.value)}><option value="">{t('Выберите кассу')}</option>{available.map(box => <option key={box.id} value={box.id}>{box.name}</option>)}</select></label>
      <label className="field"><span>{t('Год')}</span><input type="number" min="2000" max="9999" value={year} onChange={event => setYear(Number(event.target.value))}/></label>
    </div>
    {state.status === 'loading' && <p role="status">{t('Загрузка…')}</p>}
    {state.status === 'error' && <p className="error" role="alert">{state.error.message}</p>}
    {report && <><p role="status">{report.consistent ? t('Нумерация согласована.') : t('Обнаружены расхождения нумерации.')}</p>{report.sequences.map(sequence => <div key={sequence.type}><h3>{sequence.kind}</h3><p>{t('Последний номер')}: {sequence.counterLast} · {t('Выдано')}: {sequence.issued} · {t('Пропуски')}: {sequence.gaps} · {t('Дубли')}: {sequence.duplicates} · {t('Сверх счётчика')}: {sequence.beyondCounter}</p>
      {sequence.anomalies.length > 0 && <div className="table-scroll"><table><thead><tr><th scope="col">{t('Номер')}</th><th scope="col">{t('Состояние')}</th><th scope="col">{t('Пояснение')}</th><th scope="col">{t('Документы')}</th></tr></thead><tbody>{sequence.anomalies.map((row, index) => <tr key={index}><td>{row.number || '—'}</td><td>{statusLabels[row.state] || row.state}</td><td>{row.explanation}</td><td>{row.documentNumbers.join(', ') || '—'}</td></tr>)}</tbody></table></div>}
      {sequence.unnumbered.length > 0 && <p className="muted">{t('Без номера')}: {sequence.unnumbered.map(row => `${statusLabels[row.status] || row.status}: ${row.count}`).join(', ')}</p>}</div>)}</>}
  </section>;
}
