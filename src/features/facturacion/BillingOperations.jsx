import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { analyticsClient } from '../../services/analyticsClient.js';
import { BILLING_COLUMN_LABELS, REQUIRED_BILLING_COLUMNS, normalizeHiddenColumns, billingFavoriteSnapshot, parseInvoiceIdentity } from '../../../shared/billingOperations.js';

// Storage belongs to the account AND this browser. Never persist invoice rows.
export function useBillingPreferences(account) {
    const key = account == null ? null : `stockplus.billing.preferences.v1.${account}`;
    const [state, setState] = useState({ key: null, hidden: [], favorites: [] });
    useEffect(() => {
        let saved = {};
        try { if (key) saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { /* optional storage */ }
        const favorites = Array.isArray(saved.favorites) ? saved.favorites.filter(item => item && typeof item.name === 'string' && item.filters && typeof item.filters === 'object').slice(0, 12).map(item => ({ name: item.name.slice(0, 60), filters: billingFavoriteSnapshot(item.filters) })) : [];
        setState({ key, hidden: normalizeHiddenColumns(saved.hidden), favorites });
    }, [key]);
    const active = state.key === key ? state : { key, hidden: [], favorites: [] };
    const update = (patch) => {
        if (!key || state.key !== key) return;
        const next = { ...active, ...patch };
        setState(next);
        try { localStorage.setItem(key, JSON.stringify({ hidden: next.hidden, favorites: next.favorites })); } catch { /* session-only fallback */ }
    };
    return { ...active, ready: Boolean(key && state.key === key), update };
}

export function BillingFavorites({ preferences, filters, onApply }) {
    const { t } = useLanguage();
    const [name, setName] = useState('');
    const [selected, setSelected] = useState('');
    useEffect(() => { setName(''); setSelected(''); }, [preferences.key]);
    const favorite = preferences.favorites.find(x => x.name === selected);
    const save = () => {
        const next = name.trim().slice(0,60);
        if (!next || preferences.favorites.some(x => x.name === next) || preferences.favorites.length >= 12) return;
        preferences.update({ favorites: [...preferences.favorites, { name: next, filters: billingFavoriteSnapshot(filters) }] });
        setSelected(next); setName('');
    };
    return <details className="billing-operations-disclosure mt-3">
        <summary>{t('Filtros favoritos')}</summary>
        <p className="cjm-muted text-xs mt-2">{t('Guardados por usuario en este navegador. Las fechas son fijas; no se guarda el texto de búsqueda.')}</p>
        <div className="billing-operations-controls mt-2">
            <label>{t('Favorito')}<select value={selected} onChange={e => setSelected(e.target.value)}><option value="">{t('Seleccionar')}</option>{preferences.favorites.map(x => <option key={x.name}>{x.name}</option>)}</select></label>
            <button type="button" disabled={!favorite} onClick={() => onApply(favorite.filters)}>{t('Aplicar favorito')}</button>
            <button type="button" disabled={!favorite} onClick={() => { preferences.update({ favorites: preferences.favorites.filter(x => x.name !== selected) }); setSelected(''); }}>{t('Eliminar favorito')}</button>
            <label>{t('Nombre del favorito')}<input maxLength={60} value={name} onChange={e => setName(e.target.value)}/></label>
            <button type="button" disabled={!preferences.ready || !name.trim() || preferences.favorites.length >= 12 || preferences.favorites.some(x => x.name === name.trim())} onClick={save}>{t('Guardar filtros actuales')}</button>
        </div>
    </details>;
}

export function BillingColumns({ preferences }) {
    const { t } = useLanguage();
    return <details className="billing-operations-disclosure mb-3">
        <summary>{t('Personalizar columnas')}</summary>
        <p className="text-xs cjm-muted mt-2">{t('Solo cambia la tabla de escritorio; la exportación y la vista móvil conservan todas sus columnas.')}</p>
        <div className="billing-column-options mt-2">
            {BILLING_COLUMN_LABELS.map((label,i) => <label key={i}><input type="checkbox" checked={!preferences.hidden.includes(i)} disabled={!preferences.ready || REQUIRED_BILLING_COLUMNS.includes(i)} onChange={e => preferences.update({ hidden: normalizeHiddenColumns(e.target.checked ? preferences.hidden.filter(x => x !== i) : [...preferences.hidden,i]) })}/>{t(label)}</label>)}
        </div>
        <button type="button" className="billing-operation-button mt-2" disabled={!preferences.ready} onClick={() => preferences.update({hidden: []})}>{t('Restaurar columnas')}</button>
    </details>;
}

export function BillingInvoiceDrawer({ title, onClose, children }) {
    const { t } = useLanguage();
    const ref = useRef(null);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        const dialog = ref.current;
        const previous = document.activeElement;
        if (dialog && !dialog.open) dialog.showModal();
        return () => { if (dialog?.open) dialog.close(); if (previous?.isConnected) previous.focus(); };
    }, []);
    return createPortal(<dialog ref={ref} className="billing-invoice-drawer billing-workspace" aria-label={title} onCancel={e => { e.preventDefault(); closeRef.current(); }} onClick={e => { if (e.target === e.currentTarget) closeRef.current(); }}>
        <div className="billing-invoice-drawer-inner">
            <button type="button" className="billing-operation-button billing-drawer-close" autoFocus onClick={onClose}>{t('Cerrar detalle')}</button>
            {children}
        </div>
    </dialog>, document.body);
}

export function BillingInvoiceLinks({ invoice, filters, onCustomer }) {
    const { t } = useLanguage();
    const [state, setState] = useState({ loading: true, error: false, data: null });
    const identity = parseInvoiceIdentity({ ejercicio: invoice.ejercicio, canal: invoice.canal, serie: invoice.serie, numero: invoice.nfacventa });
    const key = JSON.stringify(identity);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        if (!identity) { setState({ loading:false,error:false,data:null }); return; }
        const controller = new AbortController();
        setState({loading:true,error:false,data:null});
        analyticsClient.getInvoiceLinks({ ...filters, invoiceYear: identity.ejercicio, invoiceChannel: identity.canal, invoiceSeries: identity.serie, invoiceNumber: identity.numero }, {signal:controller.signal}).then(data => {
            if (!controller.signal.aborted) setState({loading:false,error:false,data});
        }).catch(() => { if (!controller.signal.aborted) setState({loading:false,error:true,data:null}); });
        return () => controller.abort();
    }, [key, filters, retry]);
    return <section className="billing-operations-disclosure mt-4" aria-busy={state.loading}>
        <h3 className="font-semibold mb-2">{t('Documentos relacionados')}</h3>
        {invoice.cliente && <button className="billing-operation-button mb-3" type="button" onClick={() => onCustomer(invoice.cliente)}>{t('Ver facturas del cliente')}</button>}
        <p className="text-xs cjm-muted mb-2">{t('Solo vínculos verificados por ejercicio, canal, serie, número de factura y cliente. Puede haber referencias históricas sin vincular.')}</p>
        {state.loading && <p role="status">{t('Cargando documentos relacionados')}</p>}
        {state.error && <div role="alert">{t('No se pudieron consultar los documentos relacionados.')} <button className="billing-operation-button" type="button" onClick={() => setRetry(x => x+1)}>{t('Reintentar')}</button></div>}
        {!state.loading && !state.error && (!state.data?.available ? <p>{t('Trazabilidad no disponible para esta factura.')}</p> : !state.data.rows.length ? <p>{t('No hay vínculos verificados.')}</p> : <>
            <div className="overflow-x-auto"><table className="w-full text-sm billing-related-table"><thead><tr>{['Ejercicio','Canal','Albarán','Pedido'].map(x => <th key={x} scope="col">{t(x)}</th>)}</tr></thead><tbody>{state.data.rows.map((r,i) => <tr key={i}><td>{r.ejercicio}</td><td>{r.canal}</td><td>{r.numero_albaran ? [r.serie_albaran,r.numero_albaran].filter(Boolean).join('-') : '—'}</td><td>{r.numero_pedido ? [r.serie_pedido,r.numero_pedido].filter(Boolean).join('-') : '—'}</td></tr>)}</tbody></table></div>
            {state.data.truncated && <p>{t('Se muestran los primeros 500 vínculos verificados.')}</p>}
        </>)}
    </section>;
}

export function BillingClientRanking({ filters, onCustomer, formatMoney, formatNumber }) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const [result, setState] = useState({key:null,loading:false,error:false,rows:[],previousRange:null});
    const requestKey = JSON.stringify(filters);
    const state = result.key === requestKey ? result : {loading:open,error:false,rows:[],previousRange:null};
    const [retry, setRetry] = useState(0);
    const [page,setPage] = useState(1);
    useEffect(() => {
        if (!open) return;
        const controller = new AbortController();
        setPage(1); setState({key:requestKey,loading:true,error:false,rows:[],previousRange:null});
        analyticsClient.getClientRanking(filters,{signal:controller.signal}).then(data => { if (!controller.signal.aborted) setState({...data,key:requestKey,loading:false,error:false}); }).catch(() => { if (!controller.signal.aborted) setState({key:requestKey,loading:false,error:true,rows:[],previousRange:null}); });
        return () => controller.abort();
    },[open,filters,retry]);
    return <details open={open} onToggle={e => setOpen(e.currentTarget.open)} className="billing-operations-disclosure mt-4">
        <summary>{t('Ranking ampliado de clientes')}</summary>
        <p className="cjm-muted text-xs mt-2">{t('Comparación por el mismo rango de fechas del ejercicio seleccionado, sin ajuste de días laborables. Los importes conservan el signo ERP.')}</p>
        {state.previousRange && <p className="text-xs">{state.previousRange.from} → {state.previousRange.to}</p>}
        {state.loading && <p role="status">{t('Cargando ranking')}</p>}
        {state.error && <div role="alert">{t('No se pudo cargar el ranking.')} <button type="button" className="billing-operation-button" onClick={() => setRetry(x=>x+1)}>{t('Reintentar')}</button></div>}
        {open && !state.loading && !state.error && <><div className="overflow-x-auto"><table className="w-full text-sm billing-related-table"><thead><tr>{['Cliente','Facturas','Importe actual',...(state.previousRange ? ['Importe anterior','Diferencia','Variación'] : []),'Acción'].map(x => <th scope="col" key={x}>{t(x)}</th>)}</tr></thead><tbody>{state.rows.slice((page-1)*25,page*25).map((r,i) => <tr key={r.cliente ?? `missing-${i}`}><td>{r.razentre || r.cliente || '—'}<div className="text-xs cjm-muted">{r.cliente}</div></td><td>{formatNumber(r.facturas)}</td><td>{formatMoney(r.current)}</td>{state.previousRange && <><td>{formatMoney(r.previous)}</td><td>{formatMoney(r.difference)}</td><td>{r.variation == null ? '—' : `${formatNumber(r.variation)} %`}</td></>}<td>{r.cliente && <button type="button" className="billing-operation-button" onClick={()=>onCustomer(r.cliente)}>{t('Ver facturas')}</button>}</td></tr>)}</tbody></table></div>
            {!state.rows.length && <p>{t('Sin datos')}</p>}
            {state.rows.length > 25 && <div className="billing-operations-controls mt-2"><button type="button" disabled={page<=1} onClick={()=>setPage(x=>x-1)}>{t('Anterior')}</button><span>{page} / {Math.ceil(state.rows.length/25)}</span><button type="button" disabled={page*25>=state.rows.length} onClick={()=>setPage(x=>x+1)}>{t('Siguiente')}</button></div>}
        </>}
    </details>;
}
