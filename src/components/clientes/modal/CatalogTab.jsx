import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FiAlertCircle, FiCheck, FiChevronDown, FiDownload, FiPackage, FiRefreshCw, FiSearch, FiX } from 'react-icons/fi';
import { useAuthContext } from '../../../Auth/AuthContext';
import { useLanguage } from '../../../i18n/LanguageContext.jsx';
import { getClientStock } from './clientStock.js';
import {
    CATALOG_BRANDS, CATALOG_TYPES, CATALOG_PAGE_SIZE, activeCatalogProducts,
    buildCatalogRows, summarizeCatalog, filterCatalogRows, catalogStockTone,
} from './catalogView.js';
import './catalogTab.css';

const EMPTY = Object.freeze([]);
const API_BASE = import.meta.env.VITE_API_BASE_URL;

/** The result is associated with its exact request, including retry and auth.
 * An aborted request or a response from the previous selection cannot overwrite
 * the visible catalogue, purchase classification or stock. */
function useCatalogRead(loader, enabled) {
    const [attempt, setAttempt] = useState(0);
    const request = useMemo(() => ({ loader, enabled, attempt }), [loader, enabled, attempt]);
    const [result, setResult] = useState(null);
    const retry = useCallback(() => setAttempt(current => current + 1), []);

    useEffect(() => {
        if (!request.enabled) return;
        const controller = new AbortController();
        const read = async () => {
            try {
                const data = await request.loader(controller.signal);
                if (!controller.signal.aborted) setResult({ request, status: 'ready', data });
            } catch {
                if (!controller.signal.aborted) setResult({ request, status: 'error', data: EMPTY });
            }
        };
        read();
        return () => controller.abort();
    }, [request]);

    if (!enabled) return { status: 'idle', data: EMPTY, retry };
    if (result?.request !== request) return { status: 'loading', data: EMPTY, retry };
    return { status: result.status, data: result.data, retry };
}

async function readArray(response, allowNotFound = false) {
    if (allowNotFound && response.status === 404) return [];
    if (!response.ok) throw new Error('Catalog request failed');
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error('Invalid catalogue response');
    return data;
}

function BrandChoice({ brand, selected, onSelect }) {
    const [failed, setFailed] = useState(false);
    return (
        <button type="button" className="client-catalog__brand" aria-pressed={selected} onClick={onSelect}>
            <span className="client-catalog__brand-logo">
                {!failed
                    ? <img src={`${import.meta.env.BASE_URL}logos/${encodeURIComponent(brand.logo)}`} alt="" onError={() => setFailed(true)} />
                    : <strong>{brand.code}</strong>}
            </span>
            <span className="client-catalog__brand-name">{brand.name}</span>
            {selected && <span className="client-catalog__brand-check"><FiCheck aria-hidden="true" /></span>}
        </button>
    );
}

function ReadNotice({ message, retry, retryLabel }) {
    return (
        <div className="client-catalog__notice" role="alert">
            <FiAlertCircle aria-hidden="true" />
            <span>{message}</span>
            <button type="button" className="client-catalog__retry" onClick={retry}>
                <FiRefreshCw aria-hidden="true" /> {retryLabel}
            </button>
        </div>
    );
}

export default function CatalogTab({ client }) {
    const { token } = useAuthContext();
    const { language, t } = useLanguage();
    const codclien = client?.codclien;

    // Show one useful selection on entry rather than two empty tables.
    const [brand, setBrand] = useState(CATALOG_BRANDS[0].code);
    const [type, setType] = useState(CATALOG_TYPES[0].code);
    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [order, setOrder] = useState('purchase');
    const [page, setPage] = useState(1);
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState('');
    const exportRequest = useRef(null);

    useEffect(() => {
        setExporting(false);
        setExportError('');
        return () => {
            exportRequest.current?.abort();
            exportRequest.current = null;
        };
    }, [codclien, token]);

    // Continues to export all five brands and all types; UI filters are never sent.
    const exportCatalog = async () => {
        if (!codclien || !token || exportRequest.current) return;
        const controller = new AbortController();
        exportRequest.current = controller;
        setExporting(true);
        setExportError('');
        try {
            const response = await fetch(
                `${API_BASE}/api/client-purchases/client/${encodeURIComponent(codclien)}/catalog.xlsx`,
                { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal, cache: 'no-store' }
            );
            if (!response.ok || !response.headers.get('content-type')?.includes('spreadsheetml.sheet')) {
                throw new Error('No se ha podido exportar el catálogo.');
            }
            const blob = await response.blob();
            if (controller.signal.aborted) return;
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `catalogo-${String(codclien).replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`;
            document.body.appendChild(link);
            try { link.click(); } finally {
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
        } catch {
            if (!controller.signal.aborted) setExportError('No se ha podido exportar el catálogo.');
        } finally {
            if (exportRequest.current === controller) exportRequest.current = null;
            if (!controller.signal.aborted) setExporting(false);
        }
    };

    const loadPurchases = useCallback(async (signal) => readArray(await fetch(
        `${API_BASE}/api/client-purchases/client/${encodeURIComponent(codclien)}/codes`,
        { headers: { Authorization: `Bearer ${token}` }, signal, cache: 'no-store' }
    ), true), [codclien, token]);
    const purchases = useCatalogRead(loadPurchases, Boolean(codclien && token));

    const loadProducts = useCallback(async (signal) => {
        const params = new URLSearchParams({ codmarca: brand, filter: type });
        const response = await fetch(`${API_BASE}/api/products/filter?${params}`, {
            headers: { Authorization: `Bearer ${token}` }, signal,
        });
        return activeCatalogProducts(await readArray(response));
    }, [brand, type, token, codclien]);
    const catalog = useCatalogRead(loadProducts, Boolean(codclien && token));

    const codesKey = useMemo(() => JSON.stringify(catalog.data.map(product => product.codprodu)), [catalog.data]);
    const loadStock = useCallback((signal) => getClientStock(JSON.parse(codesKey), token, signal), [codesKey, token, brand, type, codclien]);
    const stock = useCatalogRead(loadStock, catalog.status === 'ready' && catalog.data.length > 0 && Boolean(token));
    const purchasesReady = purchases.status === 'ready';
    const stockReady = stock.status === 'ready';
    const rows = useMemo(() => buildCatalogRows(catalog.data, purchases.data, stock.data, purchasesReady, stockReady),
        [catalog.data, purchases.data, stock.data, purchasesReady, stockReady]);
    const summary = useMemo(() => summarizeCatalog(rows, purchasesReady), [rows, purchasesReady]);
    const effectiveStatus = purchasesReady ? statusFilter : 'all';
    const effectiveOrder = order === 'stock' && !stockReady ? 'purchase' : order;
    const filtered = useMemo(() => filterCatalogRows(rows, { query, status: effectiveStatus, order: effectiveOrder }),
        [rows, query, effectiveStatus, effectiveOrder]);
    const visible = filtered.slice(0, page * CATALOG_PAGE_SIZE);
    const locale = { es: 'es-ES', en: 'en-GB', pt: 'pt-PT' }[language] || 'es-ES';
    const whole = useMemo(() => new Intl.NumberFormat(locale), [locale]);
    const decimal = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), [locale]);
    const fmtCount = value => value == null ? '—' : whole.format(value);
    const selectBrand = code => { setBrand(code); setPage(1); };
    const selectType = code => { setType(code); setPage(1); };
    const selectStatus = next => { setStatusFilter(next); setPage(1); };
    const changeQuery = value => { setQuery(value); setPage(1); };
    const clearFilters = () => { setQuery(''); setStatusFilter('all'); setOrder('purchase'); setPage(1); };

    const choices = [
        { key: 'all', label: 'Total referencias', value: catalog.status === 'ready' ? summary.total : null, tone: 'all' },
        { key: 'purchased', label: 'Compradas', value: catalog.status === 'ready' ? summary.purchased : null, tone: 'purchased' },
        { key: 'missing', label: 'No compradas', value: catalog.status === 'ready' ? summary.missing : null, tone: 'missing' },
    ];
    const selectedBrand = CATALOG_BRANDS.find(item => item.code === brand);
    const selectedType = CATALOG_TYPES.find(item => item.code === type);

    return (
        <section className="client-catalog" aria-label={t('Catálogo del cliente')}>
            <div className="client-catalog__filters">
                <div className="client-catalog__field client-catalog__brand-field">
                    <span className="client-catalog__label">{t('Marca')}</span>
                    <div className="client-catalog__brands" role="group" aria-label={t('Marca')}>
                        {CATALOG_BRANDS.map(item => <BrandChoice key={item.code} brand={item} selected={brand === item.code} onSelect={() => selectBrand(item.code)} />)}
                    </div>
                    <select className="client-catalog__brand-select" value={brand} aria-label={t('Marca')}
                        onChange={event => selectBrand(event.target.value)}>
                        {CATALOG_BRANDS.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
                    </select>
                </div>
                <div className="client-catalog__field client-catalog__types-field">
                    <span className="client-catalog__label">{t('Tipo de catálogo')}</span>
                    <div role="group" aria-label={t('Tipo de catálogo')} className="client-catalog__types">
                        {CATALOG_TYPES.map(item => (
                            <button key={item.code} type="button" aria-pressed={type === item.code} onClick={() => selectType(item.code)}>
                                {t(item.label)}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="client-catalog__export">
                    <button type="button" onClick={exportCatalog}
                        disabled={exporting || !codclien || !token}
                        className="client-catalog__export-button">
                        <FiDownload aria-hidden="true" /> {t(exporting ? 'Preparando Excel.' : 'Exportar a Excel')}
                    </button>
                    <small>{t('Todas las marcas y tipos')}</small>
                </div>
                {exportError && <p role="alert" className="client-catalog__error">{t(exportError)}</p>}
            </div>

            <div className="client-catalog__summary">
                <div className="client-catalog__metrics" role="group" aria-label={t('Filtrar por estado de compra')}>
                    {choices.map(({ key, label, value, tone }) => (
                        <button key={key} type="button" className={`client-catalog__metric client-catalog__metric--${tone}`}
                            aria-pressed={effectiveStatus === key} disabled={key !== 'all' && !purchasesReady}
                            onClick={() => selectStatus(key)}>
                            <span>{t(label)}</span>
                            <strong>{fmtCount(value)}</strong>
                            {effectiveStatus === key && <FiCheck className="client-catalog__metric-check" aria-hidden="true" />}
                        </button>
                    ))}
                </div>
                <div className="client-catalog__coverage">
                    <div className="client-catalog__coverage-label">
                        <span>{t('Cobertura del catálogo')}</span>
                        <strong>{summary.coverage == null ? '—' : `${summary.coverage}%`}</strong>
                    </div>
                    <div className="client-catalog__progress" role="progressbar"
                        aria-label={t('Cobertura del catálogo')} aria-valuemin={0} aria-valuemax={100}
                        aria-valuenow={summary.coverage ?? undefined}>
                        <span style={{ width: `${summary.coverage ?? 0}%` }} />
                    </div>
                    <small>{t('Referencias compradas de la marca y el tipo seleccionados')}</small>
                </div>
            </div>

            <div className="client-catalog__results" aria-busy={catalog.status === 'loading'}>
                <div className="client-catalog__toolbar">
                    <div className="client-catalog__result-title">
                        <h4>{selectedBrand?.name} <span>·</span> {t(selectedType?.label)}</h4>
                        <p role="status">{catalog.status === 'ready'
                            ? t('{shown} de {total} referencias', { shown: fmtCount(visible.length), total: fmtCount(filtered.length) })
                            : t(catalog.status === 'loading' ? 'Cargando catálogo…' : 'Catálogo')}</p>
                    </div>
                    <div className="client-catalog__tools">
                        <label className="client-catalog__search">
                            <FiSearch aria-hidden="true" />
                            <input type="search" value={query} onChange={event => changeQuery(event.target.value)}
                                aria-label={t('Buscar por referencia o descripción')}
                                placeholder={t('Buscar por referencia o descripción')} />
                            {query && <button type="button" aria-label={t('Limpiar búsqueda')} onClick={() => changeQuery('')}><FiX aria-hidden="true" /></button>}
                        </label>
                        <label className="client-catalog__sort">
                            <span>{t('Ordenar por')}</span>
                            <select value={effectiveOrder} onChange={event => { setOrder(event.target.value); setPage(1); }}>
                                <option value="purchase">{t('Estado de compra')}</option>
                                <option value="reference">{t('Referencia')}</option>
                                <option value="description">{t('Descripción')}</option>
                                <option value="stock" disabled={!stockReady}>{t('Mayor stock')}</option>
                            </select>
                        </label>
                        {(query || statusFilter !== 'all' || order !== 'purchase') &&
                            <button type="button" className="client-catalog__clear" onClick={clearFilters}>{t('Quitar filtros')}</button>}
                    </div>
                </div>

                {catalog.status === 'ready' && (purchases.status === 'loading' || stock.status === 'loading') && (
                    <p className="client-catalog__pending" role="status">{t('Consultando compras y stock…')}</p>
                )}
                {purchases.status === 'error' && <ReadNotice message={t('No se han podido consultar las compras.')} retry={purchases.retry} retryLabel={t('Reintentar')} />}
                {stock.status === 'error' && <ReadNotice message={t('No se ha podido consultar el stock.')} retry={stock.retry} retryLabel={t('Reintentar')} />}
                {catalog.status === 'error' ? (
                    <ReadNotice message={t('No se ha podido cargar el catálogo.')} retry={catalog.retry} retryLabel={t('Reintentar')} />
                ) : catalog.status === 'loading' ? (
                    <div className="client-catalog__loading" role="status">
                        <span className="client-catalog__spinner" aria-hidden="true" />
                        {t('Cargando catálogo…')}
                    </div>
                ) : catalog.status !== 'ready' || !filtered.length ? (
                    <div className="client-catalog__empty">
                        <FiPackage aria-hidden="true" />
                        <strong>{t(catalog.data.length ? 'No hay referencias con estos filtros.' : 'No hay referencias en esta selección.')}</strong>
                        {catalog.data.length > 0 &&
                            <button type="button" className="client-catalog__clear" onClick={clearFilters}>{t('Quitar filtros')}</button>}
                    </div>
                ) : (
                    <>
                        <div className="client-catalog__table-wrap">
                            <table className="client-catalog__table" role="table" aria-label={t('Referencias del catálogo')}>
                                <thead role="rowgroup">
                                    <tr role="row">
                                        <th role="columnheader" scope="col">{t('Producto')}</th>
                                        <th role="columnheader" scope="col">{t('Estado de compra')}</th>
                                        <th role="columnheader" scope="col">{t('Stock disponible')}</th>
                                    </tr>
                                </thead>
                                <tbody role="rowgroup">
                                    {visible.map(product => {
                                        const tone = catalogStockTone(product.stockValue);
                                        return (
                                            <tr key={product.codprodu} role="row">
                                                <td role="cell">
                                                    <strong className="client-catalog__description">{product.desprodu || product.codprodu}</strong>
                                                    <span className="client-catalog__reference">{product.codprodu}</span>
                                                </td>
                                                <td role="cell">
                                                    <span className="client-catalog__mobile-label" aria-hidden="true">{t('Estado de compra')}</span>
                                                    <span className={`client-catalog__purchase client-catalog__purchase--${product.purchaseState}`}>
                                                        {product.purchaseState === 'purchased' && <FiCheck aria-hidden="true" />}
                                                        {t(product.purchaseState === 'purchased' ? 'Comprado' : product.purchaseState === 'missing' ? 'No comprado' : 'Sin consultar')}
                                                    </span>
                                                </td>
                                                <td role="cell">
                                                    <span className="client-catalog__mobile-label" aria-hidden="true">{t('Stock disponible')}</span>
                                                    <span className={`client-catalog__stock client-catalog__stock--${tone}`}>
                                                        {product.stockValue == null ? '—' : decimal.format(product.stockValue)}
                                                    </span>
                                                    {tone === 'low' && <span className="client-catalog__stock-note">{t('Stock bajo')}</span>}
                                                    {tone === 'unavailable' && <span className="client-catalog__stock-note">{t('Sin stock')}</span>}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        {filtered.length > visible.length && (
                            <div className="client-catalog__more">
                                <button type="button" onClick={() => setPage(current => current + 1)} className="client-catalog__retry">
                                    <FiChevronDown aria-hidden="true" /> {t('Cargar más')}
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>
        </section>
    );
}
