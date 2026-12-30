import React, {useState} from 'react';
import {t} from '../i18n/index.js';
import '../styles/features/shell.css';

export function FilterDisclosure({id, count, children}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="button secondary filter-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>
      {t('Фильтры')}{count > 0 && <span className="filter-count">{count}</span>}</button>
    <div id={id} className="filter-body" hidden={!open}>{children}</div>
  </>;
}
