import { usePortugueseLabel } from '../../i18n/LanguageContext.jsx';
import LocalizedElement from '../../i18n/LocalizedElement.jsx';
import TranslatedText from '../../i18n/TranslatedText.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AiOutlineSearch } from 'react-icons/ai';
import { FiBox } from 'react-icons/fi';
import debounce from 'lodash.debounce';

const SearchBar = ({
    searchTerm,
    setSearchTerm,
    suggestions,
    setSuggestions,
    handleSearchKeyPress,
    handleSuggestionClick,
    handleSearchInputChange,
    debounceMs = 300,
    clearOnSearch = false,
}) => {
    const ptLabel = usePortugueseLabel();
    const [localTerm, setLocalTerm] = useState(searchTerm || '');
    const [highlightedIndex, setHighlightedIndex] = useState(0);

    const wrapperRef = useRef(null);
    const suggestionsRefs = useRef([]);
    const lastEmittedRef = useRef(searchTerm || '');

    const latestInputHandler = useRef(handleSearchInputChange);
    latestInputHandler.current = handleSearchInputChange;
    const debouncedUpdate = useMemo(() => debounce((value) => {
        lastEmittedRef.current = value;
        latestInputHandler.current?.({ target: { value } });
    }, debounceMs), [debounceMs]);

    useEffect(() => () => debouncedUpdate.cancel(), [debouncedUpdate]);

    useEffect(() => {
        const incoming = searchTerm ?? '';
        if (incoming !== lastEmittedRef.current) {
            setLocalTerm(incoming.toUpperCase());
            setHighlightedIndex(0);
        }
    }, [searchTerm]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
                setSuggestions([]);
                setHighlightedIndex(0);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [setSuggestions]);

    useEffect(() => {
        const element = suggestionsRefs.current[highlightedIndex];
        if (element) element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [highlightedIndex, suggestions]);

    useEffect(() => setHighlightedIndex(0), [suggestions, localTerm]);

    const onInputChange = (event) => {
        const value = (event.target.value || '').toUpperCase();
        setLocalTerm(value);
        setSuggestions([]);
        if (debounceMs === 0) {
            lastEmittedRef.current = value;
            latestInputHandler.current?.({ target: { value } });
        } else debouncedUpdate(value);
    };

    const doSearchNow = (event) => {
        const value = (localTerm || '').trim();
        if (!value) return;

        debouncedUpdate.cancel();
        lastEmittedRef.current = value;
        setSearchTerm?.(value);
        handleSearchInputChange?.({ target: { value } });
        handleSearchKeyPress?.(event, value);
        setSuggestions([]);
        if (clearOnSearch) setLocalTerm('');
    };

    const selectSuggestion = (selected) => {
        debouncedUpdate.cancel();
        handleSuggestionClick(selected);
        setSuggestions([]);
        if (clearOnSearch) setLocalTerm('');
    };

    const onKeyDown = (event) => {
        if (event.key === 'Escape') {
            setSuggestions([]);
            setHighlightedIndex(0);
            return;
        }
        if (suggestions.length > 0) {
            if (event.key === 'ArrowDown') {
                event.preventDefault();
                setHighlightedIndex((index) => Math.min(index + 1, suggestions.length - 1));
                return;
            }

            if (event.key === 'ArrowUp') {
                event.preventDefault();
                setHighlightedIndex((index) => Math.max(index - 1, 0));
                return;
            }

            if (event.key === 'Enter') {
                event.preventDefault();
                const selected = suggestions[highlightedIndex];
                if (selected) {
                    selectSuggestion(selected);
                } else {
                    doSearchNow(event);
                }
                return;
            }
        }

        if (event.key === 'Enter') {
            event.preventDefault();
            doSearchNow(event);
        }
    };

    return (
        <div
            ref={wrapperRef}
            role="combobox"
            aria-expanded={suggestions.length > 0}
            aria-owns="product-search-listbox"
            className="cjm-stock-autocomplete relative w-full"
        >
            <label className="cjm-control-label" htmlFor="product-stock-search">
                <TranslatedText>Producto o referencia</TranslatedText>
            </label>

            <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                    <FiBox
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--cjm-muted)]"
                        aria-hidden="true"
                    />
                    <LocalizedElement><input
                        id="product-stock-search"
                        type="search"
                        value={localTerm}
                        onChange={onInputChange}
                        onKeyDown={onKeyDown}
                        autoComplete="off"
                        enterKeyHint="search"
                        aria-autocomplete="list"
                        aria-controls="product-search-listbox"
                        aria-activedescendant={suggestions.length > 0 ? `product-search-option-${highlightedIndex}` : undefined}
                        className="cjm-input cjm-stock-search-input min-h-12 rounded-xl py-3 pl-10 pr-4 uppercase"
                        placeholder="Ej. OM, DAMASCO o una referencia"
                    /></LocalizedElement>
                </div>

                <button
                    type="button"
                    onClick={() => doSearchNow({ key: 'Enter', preventDefault: () => {}, stopPropagation: () => {} })}
                    disabled={!localTerm.trim()}
                    className="cjm-primary-button inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold sm:w-auto"
                >
                    <AiOutlineSearch className="text-lg" aria-hidden="true" />{"" + ptLabel("Buscar") + " "}</button>
            </div>

            <p className="cjm-muted mt-2 text-xs leading-5">
                <TranslatedText>Pulsa Enter o selecciona una coincidencia. En móvil puedes usar el botón Buscar.</TranslatedText>
            </p>

            {suggestions.length > 0 && (
                <ul
                    id="product-search-listbox"
                    role="listbox"
                    className="absolute left-0 right-0 z-50 mt-2 max-h-[min(20rem,48dvh)] overflow-auto rounded-2xl border border-[var(--cjm-border)] bg-[var(--cjm-surface)] p-1.5 shadow-[var(--cjm-shadow)]"
                >
                    {suggestions.map((suggestion, index) => {
                        const highlighted = highlightedIndex === index;
                        return (
                            <li
                                key={suggestion.codprodu ?? index}
                                ref={(element) => (suggestionsRefs.current[index] = element)}
                                id={`product-search-option-${index}`}
                                role="option"
                                aria-selected={highlighted}
                                className={`cursor-pointer rounded-xl px-3 py-3 transition ${
                                    highlighted
                                        ? 'bg-[var(--cjm-primary-soft)] text-[var(--cjm-primary-deep)]'
                                        : 'text-[var(--cjm-text)] hover:bg-[var(--cjm-surface-muted)]'
                                }`}
                                onMouseEnter={() => setHighlightedIndex(index)}
                                onClick={() => {
                                    selectSuggestion(suggestion);
                                }}
                            >
                                <span className="block text-sm font-semibold leading-5">
                                    {suggestion.desprodu}
                                </span>
                                {suggestion.codprodu && (
                                    <span className="cjm-muted mt-0.5 block text-xs">
                                        <TranslatedText>Ref.</TranslatedText> {suggestion.codprodu}
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
};

export default SearchBar;
