import { usePortugueseLabel as useUiPortuguese } from "../../i18n/LanguageContext.jsx";
import { usePortugueseLabel } from '../../i18n/LanguageContext.jsx';
import TranslatedText from '../../i18n/TranslatedText.jsx';
import LocalizedElement from '../../i18n/LocalizedElement.jsx';
import React, { useEffect, useId, useRef, useState } from 'react';
import { FiSearch, FiX } from 'react-icons/fi';
import { useAuthContext } from '../../Auth/AuthContext';

import { normalizeClientSearchText as normalizeString, getDistinctCommercialName, matchesClientSearch } from '../../utils/clientSearch.js';

export default function SearchBar({
    searchTerm,
    setSearchTerm,
    suggestions,
    setSuggestions,
    handleSuggestionClick,
    handleSearchEnter,
    searchScope = 'clientes',
    portfolioView = 'equipo',
    country,
    province,
    // Los informes reutilizan exactamente el buscador de Clientes, pero tienen
    // su propia ruta de consulta, protegida por permisos contables.
    loadSuggestions,
    inputId: providedInputId,
    label = 'Buscar cliente',
    placeholder = 'Razón social, nombre comercial o código',
    showSearchButton = true,
    debounceMs = 0,
    minSearchChars = 2,
    showOnFocus = false,
    selectFirstOnEnter = false,
    trustServerMatches = false,
    suggestionDetail,
}) {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
    const { token } = useAuthContext();
    const generatedId = useId();
    const inputId = providedInputId || `client-search-${generatedId}`;
    const listId = `${inputId}-options`;
    const wrapperRef = useRef(null);
    const suggestionAbortRef = useRef(null);
    const suggestionTimerRef = useRef(null);
    const [loading, setLoading] = useState(false);
    const [searchError, setSearchError] = useState(false);
    const [searchCompleted, setSearchCompleted] = useState(false);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);

    const optionsVisible = showSuggestions && !loading && suggestions.length > 0;
    const activeOptionId = optionsVisible && suggestions[activeIndex] ? `${listId}-${activeIndex}` : undefined;

    useEffect(() => {
        if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView?.({ block: "nearest" });
    }, [activeOptionId]);

    useEffect(() => {
        function handleClickOutside(event) {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
                setShowSuggestions(false);
                setActiveIndex(-1);
            }
        }

        function handleKey(event) {
            if (event.key === 'Escape') {
                setShowSuggestions(false);
                setActiveIndex(-1);
            }
        }

        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKey);
        };
    }, []);

    useEffect(() => () => {
        suggestionAbortRef.current?.abort();
        clearTimeout(suggestionTimerRef.current);
    }, []);

    // Evita conservar sugerencias de la cartera anterior tras cambiar el filtro.
    useEffect(() => {
        suggestionAbortRef.current?.abort();
        clearTimeout(suggestionTimerRef.current);
        setSuggestions([]);
        setShowSuggestions(false);
        setActiveIndex(-1);
        setLoading(false);
        setSearchError(false);
        setSearchCompleted(false);
    }, [token, portfolioView, searchScope, country, province, setSuggestions]);

    async function fetchSuggestions(value) {
        suggestionAbortRef.current?.abort();
        const controller = new AbortController();
        suggestionAbortRef.current = controller;
        setLoading(true);
        setSearchError(false);
        setSearchCompleted(false);

        // Reservas consulta todos los clientes activos sin abrir permisos de
        // cartera en /api/clients. En Clientes se conserva el endpoint anterior.
        const isReserva = searchScope === 'reservas';
        const path = isReserva ? '/api/reservas/clientes/search' : '/api/clients/search';
        const params = new URLSearchParams({ query: value });
        if (isReserva) params.set('limit', '50');
        else if (portfolioView === 'propia') params.set('cartera', 'propia');
        if (!isReserva) {
            if (country) params.set('codpais', country);
            if (province) params.set('codprovi', province);
        }

        try {
            let data;
            if (typeof loadSuggestions === 'function') {
                // Resultados con el mismo formato que /api/clients/search:
                // { codclien, razclien, nomcomer? }. La carga se cancela al seguir escribiendo.
                data = await loadSuggestions(value, { signal: controller.signal });
            } else {
                const response = await fetch(
                    `${import.meta.env.VITE_API_BASE_URL}${path}?${params.toString()}`,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`,
                            'Content-Type': 'application/json',
                        },
                        signal: controller.signal,
                    }
                );
                if (!response.ok) throw new Error(`Error de búsqueda: ${response.status}`);
                data = await response.json();
            }
            if (!controller.signal.aborted) {
                if (!Array.isArray(data)) throw new Error("Respuesta de búsqueda inválida");
                setSuggestions(trustServerMatches ? data : data.filter((item) => matchesClientSearch(item, value)));
                setSearchCompleted(true);
            }
        } catch (error) {
            if (!controller.signal.aborted) {
                console.error('No se han podido cargar las sugerencias:', error);
                setSuggestions([]);
                setSearchError(true);
            }
        } finally {
            if (!controller.signal.aborted) setLoading(false);
            if (suggestionAbortRef.current === controller) suggestionAbortRef.current = null;
        }
    }

    const handleChange = (event) => {
        const value = event.target.value;
        setSearchTerm(value);

        suggestionAbortRef.current?.abort();
        clearTimeout(suggestionTimerRef.current);
        setSearchError(false);
        setSearchCompleted(false);
        setLoading(false);
        if (normalizeString(value).length >= minSearchChars) {
            setShowSuggestions(true);
            setLoading(true);
            setSuggestions([]);
            suggestionTimerRef.current = setTimeout(() => fetchSuggestions(value), Math.max(0, debounceMs));
        } else {
            setShowSuggestions(false);
            setSuggestions([]);
            setLoading(false);
        }

        setActiveIndex(-1);
    };

    const selectClient = (client) => {
        suggestionAbortRef.current?.abort();
        clearTimeout(suggestionTimerRef.current);
        setSearchTerm(client.razclien);
        setShowSuggestions(false);
        setActiveIndex(-1);
        setSuggestions([]);
        setLoading(false);
        handleSuggestionClick(client);
        handleSearchEnter();
    };

    const handleKeyDown = (event) => {
        if (event.key === 'Enter' && !showSuggestions) {
            event.preventDefault();
            handleSearchEnter();
            return;
        }

        if (!showSuggestions) return;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveIndex((index) => Math.min(index + 1, suggestions.length - 1));
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIndex((index) => Math.max(index - 1, 0));
        } else if (event.key === 'Enter') {
            event.preventDefault();
            if (selectFirstOnEnter && loading) return;
            if (activeIndex >= 0 && suggestions[activeIndex]) selectClient(suggestions[activeIndex]);
            else if (selectFirstOnEnter && suggestions.length > 0) selectClient(suggestions[0]);
            else {
                setShowSuggestions(false);
                handleSearchEnter();
            }
        }
    };

    const clearSearch = () => {
        suggestionAbortRef.current?.abort();
        clearTimeout(suggestionTimerRef.current);
        setSearchTerm('');
        setSuggestions([]);
        setShowSuggestions(false);
        setActiveIndex(-1);
        setLoading(false);
        setSearchError(false);
        setSearchCompleted(false);
        handleSearchEnter();
    };

    return (
        <div
            ref={wrapperRef}
            className="relative w-full"
        >
            <label className="cjm-control-label" id={`${inputId}-label`} htmlFor={inputId}>
                {label === 'Buscar cliente' ? <TranslatedText>Buscar cliente</TranslatedText> : uiPt(label)}
            </label>

            <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                    <FiSearch
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--cjm-muted)]"
                        aria-hidden="true"
                    />
                    <LocalizedElement><input
                        id={inputId}
                        type="search"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-haspopup="listbox"
                        aria-expanded={optionsVisible}
                        aria-controls={optionsVisible ? listId : undefined}
                        aria-activedescendant={activeOptionId}
                        placeholder={placeholder}
                        value={searchTerm}
                        onChange={handleChange}
                        onKeyDown={handleKeyDown}
                        onFocus={() => {
                            if (!showOnFocus) {
                                if (suggestions.length && normalizeString(searchTerm).length >= minSearchChars) setShowSuggestions(true);
                                return;
                            }
                            suggestionAbortRef.current?.abort();
                            clearTimeout(suggestionTimerRef.current);
                            setShowSuggestions(true);
                            fetchSuggestions(searchTerm);
                        }}
                        autoComplete="off"
                        enterKeyHint="search"
                        className="cjm-input cjm-search-custom-clear min-h-12 rounded-xl py-3 pl-10 pr-11"
                    /></LocalizedElement>

                    {searchTerm && (
                        <LocalizedElement><button
                            type="button"
                            onClick={clearSearch}
                            className="cjm-icon-button cjm-search-clear absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg border-0 bg-transparent"
                            aria-label="Limpiar búsqueda"
                        >
                            <FiX aria-hidden="true" />
                        </button></LocalizedElement>
                    )}
                </div>

                {showSearchButton && (
                    <button
                        type="button"
                        onClick={() => { setShowSuggestions(false); handleSearchEnter(); }}
                        className="cjm-primary-button min-h-12 w-full rounded-xl px-5 py-3 text-sm font-semibold sm:w-auto"
                    >
                        <FiSearch aria-hidden="true" />{"" + ptLabel("Buscar") + " "}</button>
                )}
            </div>

            <div role="status" aria-live="polite" className={showSuggestions && (loading || searchError || (searchCompleted && !suggestions.length)) ? "cjm-search-feedback" : "sr-only"}>
                {showSuggestions && loading && <TranslatedText>Buscando coincidencias…</TranslatedText>}
                {showSuggestions && !loading && searchError && <TranslatedText>No se ha podido buscar. Prueba de nuevo.</TranslatedText>}
                {showSuggestions && !loading && !searchError && searchCompleted && !suggestions.length && <TranslatedText>Sin coincidencias. Prueba con otro nombre o código.</TranslatedText>}
            </div>
            {optionsVisible && (
                <ul
                    className="absolute left-0 right-0 z-50 mt-2 max-h-[min(20rem,48dvh)] overflow-y-auto rounded-2xl border border-[var(--cjm-border)] bg-[var(--cjm-surface)] p-1.5 shadow-[var(--cjm-shadow)]"
                    id={listId}
                    role="listbox"
                    aria-labelledby={`${inputId}-label`}
                >
                    {suggestions.map((client, index) => {
                        const active = index === activeIndex;
                        const commercialName = getDistinctCommercialName(client);
                        return (
                            <li
                                key={`${client.codclien}-${index}`}
                                id={`${listId}-${index}`}
                                role="option"
                                aria-selected={active}
                                className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-3 transition ${
                                    active
                                        ? 'bg-[var(--cjm-primary-soft)] text-[var(--cjm-primary-deep)]'
                                        : 'text-[var(--cjm-text)] hover:bg-[var(--cjm-surface-muted)]'
                                }`}
                                onMouseEnter={() => setActiveIndex(index)}
                                onClick={() => selectClient(client)}
                            >
                                <span className="min-w-0 truncate text-sm font-semibold">
                                    {client.razclien}
                                    {commercialName && <span className="block whitespace-normal break-words text-xs font-normal text-[var(--cjm-muted)]"><TranslatedText>Nombre comercial</TranslatedText>: {commercialName}</span>}
                                    {suggestionDetail && <span className="block whitespace-normal text-xs font-normal">{suggestionDetail(client)}</span>}
                                </span>
                                <span className="cjm-badge shrink-0">{client.codclien}</span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
