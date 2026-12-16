import { useLanguage, usePortugueseLabel } from '../../i18n/LanguageContext.jsx';
/* global __STOCK_NEWS__ */
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaRegNewspaper } from 'react-icons/fa';
import historial from './historial.json';
import historialPt from './historial.pt.json';
import './novedades.css';

const recent = typeof __STOCK_NEWS__ === 'undefined' ? [] : __STOCK_NEWS__;
const rows = [...recent, ...historial.filter(r => !recent.some(n => n.v === r.v))];
const years = [...new Set(rows.map(r => r.d.slice(0,4)))];
const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

const latest = rows[0];
const marker = JSON.stringify(latest);
const version = v => /^\d/.test(v) ? 'v' + v : v;

export default function Novedades({account}) {
  const { language: appLanguage } = useLanguage();
  const ptLabel = usePortugueseLabel();

  const dateFormat = new Intl.DateTimeFormat(appLanguage === 'pt' ? 'pt-PT' : 'es-ES', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
  const dialog = useRef(null);
  const list = useRef(null);
  const key = 'stock.novedades.' + account;
  const [seen,setSeen] = useState(() => {
    try { return localStorage.getItem(key) === marker; } catch { return false; }
  });
  const [query,setQuery] = useState('');
  const [year,setYear] = useState('');
  const [limit,setLimit] = useState(12);
  const [open,setOpen] = useState(false);
  const displayText = r => {
    if (appLanguage !== 'pt') return r.text;
    if (r.textPt) return r.textPt;
    if (Object.hasOwn(historialPt, r.text)) return historialPt[r.text];
    if (r.text.startsWith('Cambios en ')) {
      return ptLabel('Cambios en {areas}', {areas: r.text.slice('Cambios en '.length).split(', ').map(area => ptLabel(area)).join(', ')});
    }
    return ptLabel(r.text);
  };
  const filtered = open ? rows.filter(r => r.d.startsWith(year) &&
    normalize(version(r.v)+' '+r.text+' '+displayText(r)+' '+r.d).includes(normalize(query))) : [];
  function show() {
    setOpen(true);
    dialog.current.showModal();
    setSeen(true);
    try { localStorage.setItem(key,marker); } catch { /* almacenamiento desactivado */ }
  }
  function filter(q,y) {
    setQuery(q);
    setYear(y);
    setLimit(12);
    list.current.scrollTop = 0;
  }
  return <>
    <button className="cjm-icon-button spNewsButton" onClick={show} type="button" aria-haspopup="dialog"
      title={ptLabel("Novedades")} aria-label={seen ? ptLabel('Novedades') : ptLabel('Novedades sin leer')}>
      <FaRegNewspaper aria-hidden="true"/><span>{ptLabel("Novedades")}</span>{!seen && <i/>}
    </button>
    {createPortal(<dialog className="spNews" ref={dialog} aria-labelledby="spNewsTitle"
      onClose={() => {setOpen(false); filter('','');}}>
      <div className="spNewsTop">
        <button type="button" aria-label={ptLabel("Cerrar novedades")} onClick={() => dialog.current.close()}>×</button>
        <small>{appLanguage === 'pt' ? 'STOCK+ / HISTÓRICO' : ptLabel("STOCK+ / HISTORIAL")}</small>
        <h2 id="spNewsTitle">{ptLabel("Novedades")}</h2>
        <div className="spFilters">
          <input type="search" aria-label={ptLabel("Buscar en novedades")} placeholder={ptLabel("Versión o tema")} value={query} onChange={e => filter(e.target.value,year)}/>
          <select aria-label={ptLabel("Año")} value={year} onChange={e => filter(query,e.target.value)}>
            <option value="">Todos</option>{years.map(y => <option key={y}>{y}</option>)}
          </select>
        </div>
        <div role="status">{filtered.length} {ptLabel(filtered.length === 1 ? 'entrada' : 'entradas')}</div>
      </div>
      <div className="spNewsList" ref={list} tabIndex={0} aria-label={ptLabel("Historial de cambios")}>
        {filtered.slice(0,limit).map(r => <article key={r.v+r.d} className={r === latest ? 'spLatest' : ''}>
          <div><strong>{ptLabel(version(r.v))}</strong>{r === latest && <b>{ptLabel("Más reciente")}</b>}
          <time dateTime={r.d}>{dateFormat.format(new Date(r.d))}</time></div>
          <p>{displayText(r)}</p>
        </article>)}
        {!filtered.length && <><p>{ptLabel("No hay novedades con esos filtros.")}</p><button type="button" onClick={() => filter('','')}>{ptLabel("Limpiar filtros")}</button></>}
        {limit < filtered.length && <button type="button" onClick={() => setLimit(n => n+12)}>{ptLabel("Ver más cambios")}</button>}
      </div>
    </dialog>,document.body)}
  </>;
}
