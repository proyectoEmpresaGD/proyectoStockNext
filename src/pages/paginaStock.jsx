import { usePortugueseLabel as useUiPortuguese } from "../i18n/LanguageContext.jsx";
import { usePortugueseLabel } from '../i18n/LanguageContext.jsx';
import { acceptEstimatedDates } from '../features/stock/estimatedDateRequests.js';
import { translateCurrent } from '../i18n/translations.js';
import TranslatedText from '../i18n/TranslatedText.jsx';
import { useSearchParams } from 'react-router-dom';
import { matchesLinkedProduct } from '../features/entradas/stockDeepLink.js';
import LocalizedElement from '../i18n/LocalizedElement.jsx';
// src/pages/paginaStock.jsx
import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import SearchBar from '../components/productos/SearchBar';
import ProductTable from '../components/productos/ProductTable';
import PaginationControls from '../components/PaginationControls';
import { useAuthContext } from '../Auth/AuthContext';
import { AiOutlineLoading3Quarters, AiOutlineSearch } from 'react-icons/ai';
import { FaTimes } from 'react-icons/fa';
import { FiHelpCircle, FiPackage } from 'react-icons/fi';
import PageShell from '../common/PageShell.jsx';
import PageHeader from '../common/PageHeader.jsx';
import { QueryLoading, QueryError } from '../common/QueryState.jsx';
import EmptyState from '../common/EmptyState.jsx';

function Stock() {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
    const { token } = useAuthContext();
    const [routeParams] = useSearchParams();
    const linkedQueryCode = (routeParams.get('buscar') || '').trim().slice(0, 120);
    const [linkedProductCode, setLinkedProductCode] = useState('');

    const SEARCH_FETCH_LIMIT = 5000;

    const [stocks, setStocks] = useState([]);
    const [loadingStock, setLoadingStock] = useState(true);
    const [stockError, setStockError] = useState(false);
    const [stockRetry, setStockRetry] = useState(0);
    const [hasSearched, setHasSearched] = useState(false);
    const [loadingSearch, setLoadingSearch] = useState(false);
    const [loadingFechas, setLoadingFechas] = useState(false);
    const [error, setError] = useState(null);
    const [resultsRaw, setResultsRaw] = useState([]);
    const [currentPage, setCurrentPage] = useState(1);
    const [searchTerm, setSearchTerm] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [fechasByCode, setFechasByCode] = useState({});
    const [showHelpModal, setShowHelpModal] = useState(false);

    const itemsPerPage = 10;
    const requestedFechasRef = useRef(new Set());
    const suggestAbortRef = useRef(null);
    const searchAbortRef = useRef(null);
    const fechasAbortRef = useRef(null);

    const normStr = useCallback((value) => String(value ?? '').trim(), []);
    const onlyDigits = useCallback((value) => (String(value ?? '').match(/\d+/g) || []).join(''), []);

    const getAny = (obj, keys) => {
        for (const key of keys) {
            if (obj && obj[key] !== undefined && obj[key] !== null) {
                return obj[key];
            }
        }

        return undefined;
    };

    const productKeys = useCallback(
        (product) => {
            const full = normStr(getAny(product, ['codprodu', 'CODPRODU', 'codigo', 'code', 'referencia']));
            const num = onlyDigits(full);
            const marca = normStr(getAny(product, ['codmarca', 'CODMARCA', 'marca', 'MARCA']));

            return { full, num, marca };
        },
        [normStr, onlyDigits]
    );

    const normalizeLots = useCallback((arr = []) => {
        return arr
            .map((lote) => {
                const codloteVal = getAny(lote, [
                    'codlote',
                    'CODLOTE',
                    'lote',
                    'LOTE',
                    'codigo_lote',
                    'codigo',
                    'code',
                    'CODIGO',
                ]);

                const stockDisponibleRaw = getAny(lote, [
                    'stockactual',
                    'STOCKACTUAL',
                    'stockdisponible',
                    'STOCKDISPONIBLE',
                    'stock_disponible',
                    'stock_actual',
                    'cantidad',
                    'CANTIDAD',
                    'qty',
                    'quantity',
                ]);

                const stockTotalRaw = getAny(lote, ['stocktotal', 'STOCKTOTAL', 'stock_total']);
                const stockReservadoRaw = getAny(lote, ['stockreservado', 'STOCKRESERVADO', 'stock_reservado']);

                const stockDisponible = Number.parseFloat(stockDisponibleRaw || 0);
                const stockReservado = Number.parseFloat(stockReservadoRaw || 0);

                const stockTotal = Number.parseFloat(
                    stockTotalRaw ?? Number(stockDisponible || 0) + Number(stockReservado || 0)
                );

                return {
                    codlote: String(codloteVal ?? ''),
                    stockactual: Number.isFinite(stockDisponible) ? stockDisponible.toFixed(2) : '0.00',
                    stocktotal: Number.isFinite(stockTotal) ? stockTotal.toFixed(2) : '0.00',
                    stockreservado: Number.isFinite(stockReservado) ? stockReservado.toFixed(2) : '0.00',
                };
            })
            .filter((lote) => lote.codlote !== '');
    }, []);

    // Contractalia queda excluida incluso si se abre una referencia directa desde Entradas.
    const isExcludedBrand = useCallback(
        (product) => ['CTL', 'CONTRACTALIA'].includes(
            String(getAny(product, ['codmarca', 'CODMARCA', 'marca', 'MARCA']) ?? '').trim().toUpperCase()
        ),
        []
    );

    const isValidProduct = useCallback(
        (product) =>
            ['ARE', 'FLA', 'CJM', 'HAR', 'BAS'].includes(String(product.codmarca || '').trim().toUpperCase()) &&
            !/^(PORTADA|KIT|COMPOSICION ESPECIAL|COLECCIÓN|CUTTING|QUALITY|ALFOMBRA|ANUNCIADA|MULETON|ATLAS|ALQUILER|CALCUTA C35|TAPILLA|LÁMINA|ACCESORIOS MUESTRARIOS|CONTRAPORTADA|ALFOMBRAS|AGARRADERAS|ARRENDAMIENTOS INTRACOMUNITARIOS|\d+)/i.test(
                product.desprodu
            ) &&
            !/(FUERA DE COLECCION|FUERA DE COLECCIÓN)/i.test(product.desprodu),
        []
    );

    const stockByProd = useMemo(() => {
        const map = new Map();

        for (const stock of stocks) {
            const key = normStr(
                getAny(stock, [
                    'codprodu',
                    'CODPRODU',
                    'cod_product',
                    'COD_PRODUCTO',
                    'codigo',
                    'code',
                    'referencia',
                ])
            ).toUpperCase();

            if (key) {
                map.set(key, stock);
            }
        }

        return map;
    }, [stocks, normStr]);

    const computeCombined = useCallback(
        (productsList) =>
            productsList
                .filter((product) => !isExcludedBrand(product) && (isValidProduct(product) || matchesLinkedProduct(product, linkedProductCode)))
                .map((product) => {
                    const key = normStr(product.codprodu).toUpperCase();
                    const stock = stockByProd.get(key);

                    const stockDisponible = stock ? parseFloat(stock.stockactual || 0) : 0;
                    const stockReservado = stock ? parseFloat(stock.stockreservado || 0) : 0;

                    const stockTotal = stock
                        ? parseFloat(
                            stock.stocktotal ??
                            stock.STOCKTOTAL ??
                            Number(stockDisponible || 0) + Number(stockReservado || 0)
                        )
                        : 0;

                    return {
                        ...product,
                        stockactual: Number.isFinite(stockDisponible) ? stockDisponible.toFixed(2) : '0.00',
                        stocktotal: Number.isFinite(stockTotal) ? stockTotal.toFixed(2) : '0.00',
                        stockreservado: Number.isFinite(stockReservado) ? stockReservado.toFixed(2) : '0.00',
                        canpenfabri: stock ? parseFloat(stock.canpenfabri || 0).toFixed(2) : '0.00',
                        canpenrecib: stock ? parseFloat(stock.canpenrecib || 0).toFixed(2) : '0.00',
                        canpenservir: stock ? parseFloat(stock.canpenservir || 0).toFixed(2) : '0.00',
                        fechaestimada: fechasByCode[key] || null,
                        plaentre: stock?.plaentre || null,
                        cantminima: stock?.cantminima || null,
                    };
                }),
        [stockByProd, isValidProduct, isExcludedBrand, normStr, fechasByCode, linkedProductCode]
    );

    useEffect(() => {
        if (!token) return;

        const controller = new AbortController();
        setLoadingStock(true);
        setStockError(false);
        setStocks([]);
        requestedFechasRef.current = new Set();
        setFechasByCode({});

        fetch(`${import.meta.env.VITE_API_BASE_URL}/api/stock`, {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${token}` },
        })
            .then((response) => {
                if (!response.ok) {
                    throw new Error('Error loading stock');
                }

                return response.json();
            })
            .then((stockData) => {
                if (!Array.isArray(stockData)) throw new Error("Invalid stock response");
                if (!controller.signal.aborted) setStocks(stockData);
            })
            .catch(() => { if (!controller.signal.aborted) setStockError(true); })
            .finally(() => { if (!controller.signal.aborted) setLoadingStock(false); });
        return () => controller.abort();
    }, [token, stockRetry]);

    const combinedResults = useMemo(() => computeCombined(resultsRaw), [resultsRaw, computeCombined]);

    const totalPages = useMemo(() => {
        const count = combinedResults.length;
        return Math.max(1, Math.ceil(count / itemsPerPage));
    }, [combinedResults.length]);

    const pagedProducts = useMemo(() => {
        const start = (currentPage - 1) * itemsPerPage;
        return combinedResults.slice(start, start + itemsPerPage);
    }, [combinedResults, currentPage]);

    useEffect(() => {
        setLoadingFechas(false);
        if (!token) return;
        if (!resultsRaw.length || loadingSearch) return;

        const visibleList = resultsRaw.filter((product) => !isExcludedBrand(product) && (isValidProduct(product) || matchesLinkedProduct(product, linkedProductCode))).slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
        const codesAll = visibleList.map((product) => normStr(product.codprodu)).filter(Boolean);
        const completedCodes = requestedFechasRef.current;
        const codes = [...new Set(codesAll)].filter((code) => !completedCodes.has(code));

        if (!codes.length) return;

        fechasAbortRef.current?.abort?.();

        const controller = new AbortController();
        fechasAbortRef.current = controller;

        setLoadingFechas(true);

        fetch(`${import.meta.env.VITE_API_BASE_URL}/api/stock/fechas?codes=${encodeURIComponent(codes.join(','))}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
            cache: 'no-store',
        })
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error('Error loading fechas'))))
            .then((data) => {
                const accepted = acceptEstimatedDates({ codes, data, completedCodes, currentCodes: requestedFechasRef.current, signal: controller.signal });
                if (accepted && Object.keys(accepted).length) setFechasByCode((prev) => ({ ...prev, ...accepted }));
            })
            .catch(() => { /* Failed or cancelled codes remain eligible for a later request. */ })
            .finally(() => { if (!controller.signal.aborted) setLoadingFechas(false); });

        return () => controller.abort();
    }, [token, resultsRaw, currentPage, itemsPerPage, normStr, loadingSearch, isExcludedBrand, isValidProduct, linkedProductCode]);

    const fuzzyFilter = useCallback(
        (product, term) =>
            term
                .toLowerCase()
                .split(' ')
                .filter(Boolean)
                .every((piece) => `${product.desprodu || ''} ${product.codprodu || ''}`.toLowerCase().includes(piece)),
        []
    );

    useEffect(() => {
        const normalizedSearchTerm = searchTerm.trim();

        if (normalizedSearchTerm.length < 2 || !token || (linkedQueryCode && normalizedSearchTerm === linkedQueryCode)) {
            suggestAbortRef.current?.abort?.();
            setSuggestions([]);
            return;
        }

        const controller = new AbortController();

        suggestAbortRef.current?.abort?.();
        suggestAbortRef.current = controller;

        const timeout = setTimeout(() => {
            fetch(
                `${import.meta.env.VITE_API_BASE_URL}/api/products/search?query=${encodeURIComponent(
                    normalizedSearchTerm
                )}&limit=200`,
                {
                    headers: { Authorization: `Bearer ${token}` },
                    signal: controller.signal,
                }
            )
                .then((response) => {
                    if (!response.ok) {
                        throw new Error();
                    }

                    return response.json();
                })
                .then((data) => {
                    const validSuggestions = Array.isArray(data)
                        ? data
                            .filter(isValidProduct)
                            .filter((product) =>
                                fuzzyFilter(product, normalizedSearchTerm)
                            )
                        : [];

                    if (!controller.signal.aborted) setSuggestions(validSuggestions);
                })
                .catch(() => { });
        }, 250);

        return () => {
            clearTimeout(timeout);
            controller.abort();
        };
    }, [searchTerm, token, isValidProduct, fuzzyFilter, linkedQueryCode]);

    const performSearch = useCallback(
        (query, exact = false) => {
            const cleanQuery = String(query || '').trim();

            if (!cleanQuery) return;

            suggestAbortRef.current?.abort();
            setSuggestions([]);
            setLoadingSearch(true);
            setHasSearched(true);
            setError(null);
            setLinkedProductCode('');

            requestedFechasRef.current = new Set();
            setFechasByCode({});

            searchAbortRef.current?.abort?.();

            const controller = new AbortController();
            searchAbortRef.current = controller;

            fetch(
                exact
                    ? `${import.meta.env.VITE_API_BASE_URL}/api/products/${encodeURIComponent(cleanQuery)}`
                    : `${import.meta.env.VITE_API_BASE_URL}/api/products/search?query=${encodeURIComponent(cleanQuery)}&limit=${SEARCH_FETCH_LIMIT}`,
                {
                    headers: { Authorization: `Bearer ${token}` },
                    signal: controller.signal,
                }
            )
                .then((response) => {
                    if (!response.ok) {
                        throw new Error('Error search');
                    }

                    return response.json();
                })
                .then((data) => {
                    if (controller.signal.aborted) return;
                    if (exact) {
                        if (!matchesLinkedProduct(data, cleanQuery) || !isValidProduct(data)) throw new Error('Invalid product response');
                        setResultsRaw([data]);
                    } else {
                        if (!Array.isArray(data)) throw new Error("Invalid search response");
                        setResultsRaw(data);
                    }
                    setCurrentPage(1);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                })
                .catch((err) => {
                    if (controller.signal.aborted || err?.name === 'AbortError') return;
                    setResultsRaw([]);
                    setError(translateCurrent('No se ha podido realizar la búsqueda.'));
                })
                .finally(() => { if (!controller.signal.aborted) setLoadingSearch(false); });
        },
        [token, SEARCH_FETCH_LIMIT, isValidProduct]
    );

    useEffect(() => () => searchAbortRef.current?.abort(), [token]);

    // Acceso directo desde Entradas: consulta la referencia exacta y muestra
    // también libros/muestrarios que no pasan los filtros del buscador general.
    // No se convierte la referencia en una búsqueda por descripción.
    useEffect(() => {
        if (!linkedQueryCode || !token) {
            setLinkedProductCode('');
            return undefined;
        }
        const controller = new AbortController();
        searchAbortRef.current?.abort();
        searchAbortRef.current = controller;
        setLinkedProductCode(linkedQueryCode);
        setSearchTerm(linkedQueryCode);
        setSuggestions([]);
        setError(null);
        setResultsRaw([]);
        setLoadingSearch(true);
        setHasSearched(true);
        requestedFechasRef.current = new Set();
        setFechasByCode({});
        fetch(`${import.meta.env.VITE_API_BASE_URL}/api/products/${encodeURIComponent(linkedQueryCode)}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
            cache: 'no-store',
        })
            .then((response) => {
                if (!response.ok) throw new Error('No se pudo abrir la referencia exacta.');
                return response.json();
            })
            .then((product) => {
                if (controller.signal.aborted) return;
                if (!matchesLinkedProduct(product, linkedQueryCode)) {
                    throw new Error('La referencia solicitada no coincide con el producto recibido.');
                }
                if (isExcludedBrand(product)) {
                    throw new Error('Este artículo no está disponible en Stock.');
                }
                setResultsRaw([product]);
                setCurrentPage(1);
                window.scrollTo({ top: 0, behavior: 'auto' });
            })
            .catch((error) => {
                if (controller.signal.aborted) return;
                setResultsRaw([]);
                setError(error.message || 'No se pudo abrir la referencia exacta.');
            })
            .finally(() => { if (!controller.signal.aborted) setLoadingSearch(false); });
        return () => controller.abort();
    }, [linkedQueryCode, token, isExcludedBrand]);

    const handleSearchKeyPress = (event, explicitValue) => {
        if (event.key !== 'Enter') return;

        event.preventDefault();
        event.stopPropagation();

        performSearch(explicitValue || searchTerm);
        setSuggestions([]);
        setSearchTerm('');
    };

    const handleSuggestionClickLocal = (product) => {
        performSearch(product.codprodu, true);
        setSuggestions([]);
        setSearchTerm('');
    };

    const handlePageChange = (pageNum) => {
        const page = Math.max(1, Math.min(pageNum, totalPages));

        setCurrentPage(page);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const fetchProductLots = useCallback(
        async (product) => {
            if (!token || !product) return [];

            const { full, num, marca } = productKeys(product);
            const numNoZeros = String(Number(num || 0));
            const marcaClean = String(marca || '').trim().toUpperCase();
            const almQuery = 'alm=0';

            const candidates = [full, num, numNoZeros, `${marcaClean}${num}`, `${marcaClean}${numNoZeros}`]
                .map((value) => String(value ?? '').trim())
                .filter((value) => value.length > 0);

            const seen = new Set();

            const uniqueCandidates = candidates.filter((candidate) => {
                if (seen.has(candidate)) return false;
                seen.add(candidate);
                return true;
            });

            const tryFetch = async (candidate) => {
                const url = `${import.meta.env.VITE_API_BASE_URL}/api/stocklotes/stocklotes/${encodeURIComponent(
                    candidate
                )}?${almQuery}`;

                const response = await fetch(url, {
                    headers: { Authorization: `Bearer ${token}` },
                });

                if (!response.ok) throw new Error("Could not load batches");

                const raw = await response.json();

                const arr = Array.isArray(raw)
                    ? raw
                    : Array.isArray(raw?.lotes)
                        ? raw.lotes
                        : Array.isArray(raw?.data)
                            ? raw.data
                            : null;

                if (!arr) throw new Error("Invalid batches response");
                return normalizeLots(arr);
            };

            for (const candidate of uniqueCandidates) {
                const lots = await tryFetch(candidate);

                if (lots.length) {
                    return lots;
                }
            }

            return [];
        },
        [token, productKeys, normalizeLots]
    );

    const anyLoading = loadingStock || loadingSearch;

    return (
        <PageShell maxWidth="max-w-6xl" variant="operational" className="cjm-stock-page mt-5 sm:mt-6">
            <PageHeader
                eyebrow="Operaciones · Almacén"
                title="Consulta de stock"
                description={ptLabel("Busca productos, comprueba el disponible real, las reservas, los lotes y las fechas estimadas desde cualquier dispositivo.")}
                icon={FiPackage}
                actions={(
                    <button
                        type="button"
                        onClick={() => setShowHelpModal(true)}
                        className="cjm-ghost-button w-full sm:w-auto"
                    >
                        <FiHelpCircle className="text-lg" aria-hidden="true" />
                        <TranslatedText>Cómo funciona</TranslatedText>
                    </button>
                )}
            />

            <LocalizedElement><section className="cjm-toolbar cjm-stock-search-panel mt-5 sm:mt-6" aria-label="Buscador de stock">
                <div>
                    <SearchBar
                        searchTerm={searchTerm}
                        setSearchTerm={setSearchTerm}
                        suggestions={suggestions}
                        setSuggestions={setSuggestions}
                        debounceMs={0}
                        clearOnSearch
                        handleSearchInputChange={(event) => {
                            suggestAbortRef.current?.abort();
                            setSuggestions([]);
                            setSearchTerm(event.target.value);
                        }}
                        handleSearchKeyPress={handleSearchKeyPress}
                        handleSuggestionClick={handleSuggestionClickLocal}
                    />

                    <div className="mt-3 flex min-h-6 flex-wrap items-center gap-2">
                        {loadingSearch && (
                            <span className="cjm-brand-chip px-3 py-1.5 text-xs font-semibold">
                                <AiOutlineLoading3Quarters className="animate-spin" aria-hidden="true" />
                                <TranslatedText>Buscando productos…</TranslatedText>
                            </span>
                        )}

                        {loadingFechas && (
                            <span className="cjm-brand-chip px-3 py-1.5 text-xs font-semibold">
                                <AiOutlineLoading3Quarters className="animate-spin" aria-hidden="true" />
                                <TranslatedText>Actualizando fechas…</TranslatedText>
                            </span>
                        )}

                        {!anyLoading && !stockError && !error && !!combinedResults.length && (
                            <span className="cjm-badge sm:ml-auto">
                                {combinedResults.length} <TranslatedText>resultado</TranslatedText>{combinedResults.length === 1 ? '' : 's'}
                            </span>
                        )}
                    </div>
                </div>
            </section></LocalizedElement>

            <section className="cjm-stock-results mt-5 sm:mt-6" aria-busy={anyLoading}>
                {anyLoading ? (
                    <QueryLoading message={loadingStock ? uiPt("Preparando el stock…") : uiPt("Buscando productos…")} />
                ) : stockError ? (
                    <QueryError message={uiPt("No se ha podido cargar el stock.")} onRetry={() => setStockRetry(n => n + 1)} />
                ) : error ? (
                    <QueryError message={uiPt(error)} />
                ) : hasSearched && !combinedResults.length ? (
                    <EmptyState title={translateCurrent("No se han encontrado artículos.")} description={translateCurrent("Prueba con otra referencia o descripción.")} />
                ) : (
                    <>
                        <ProductTable products={pagedProducts} fetchProductLots={fetchProductLots} />

                        {!!combinedResults.length && (
                            <PaginationControls
                                currentPage={currentPage}
                                totalPages={totalPages}
                                handlePageChange={handlePageChange}
                            />
                        )}
                    </>
                )}
            </section>

            {showHelpModal && (
                <div className="cjm-modal-backdrop" role="presentation" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setShowHelpModal(false);
                }}>
                    <section
                        className="cjm-modal sm:max-w-2xl"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="stock-help-title"
                    >
                        <div className="cjm-modal-header flex items-start justify-between gap-4 border-b px-4 py-4 sm:px-6">
                            <div className="min-w-0">
                                <p className="cjm-kicker"><TranslatedText>Guía rápida</TranslatedText></p>
                                <h2 id="stock-help-title" className="mt-1 text-lg font-semibold app-text sm:text-xl">
                                    <TranslatedText>Cómo interpretar el stock</TranslatedText>
                                </h2>
                                <p className="cjm-muted mt-1 text-sm">
                                    <TranslatedText>Referencia rápida para búsquedas, reservas y lotes.</TranslatedText>
                                </p>
                            </div>

                            <LocalizedElement><button
                                type="button"
                                onClick={() => setShowHelpModal(false)}
                                className="cjm-icon-button inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                                aria-label="Cerrar ayuda"
                            >
                                <FaTimes aria-hidden="true" />
                            </button></LocalizedElement>
                        </div>

                        <div className="cjm-modal-body space-y-3 px-4 py-5 sm:px-6">
                            {[
                                ['Buscador', 'Busca por referencia, código o nombre. Pulsa Enter, toca Buscar o selecciona una sugerencia.'],
                                ['Stock disponible', 'Es la cantidad que puede utilizarse después de descontar las reservas activas.'],
                                ['Lotes', 'El detalle muestra el disponible, reservado y total real de cada lote o pieza.'],
                                ['Fecha estimada', 'La previsión se expresa en días laborables y añade el margen operativo configurado.'],
                            ].map(([title, text]) => (
                                <div key={title} className="cjm-data-card">
                                    <h3 className="text-sm font-semibold app-text">{title}</h3>
                                    <p className="cjm-muted mt-1 text-sm leading-6">{text}</p>
                                </div>
                            ))}
                        </div>

                        <div className="cjm-modal-footer flex justify-end border-t px-4 py-4 sm:px-6">
                            <button
                                type="button"
                                onClick={() => setShowHelpModal(false)}
                                className="cjm-primary-button min-h-11 w-full rounded-xl px-5 py-2.5 text-sm font-semibold sm:w-auto"
                            >{"" + ptLabel("Entendido") + " "}</button>
                        </div>
                    </section>
                </div>
            )}
        </PageShell>
    );
}

export default Stock;