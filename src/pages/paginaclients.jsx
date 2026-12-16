import { usePortugueseLabel as useUiPortuguese } from "../i18n/LanguageContext.jsx";
import { usePortugueseLabel } from '../i18n/LanguageContext.jsx';
import LocalizedElement from '../i18n/LocalizedElement.jsx';
import TranslatedText from '../i18n/TranslatedText.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Select from 'react-select';
import {
    FiChevronDown,
    FiFilter,
    FiRotateCcw,
    FiShield,
    FiTrendingUp,
    FiUsers,
    FiUserCheck,
} from 'react-icons/fi';
import { useAuthContext } from '../Auth/AuthContext';
import { provinces, countryCodes } from '../Constants/constants';
import SearchBar from '../components/clientes/SearchBarClients';
import ClientTable from '../components/clientes/clientstable.jsx';
import ClientModal from '../components/clientes/modal/ClientModal';
import ClientOwnershipCheck from '../components/clientes/ClientOwnershipCheck.jsx';
import PaginationControls from '../components/PaginationControls';
import PageShell from '../common/PageShell.jsx';
import PageHeader from '../common/PageHeader.jsx';
import { QueryLoading, QueryError } from '../common/QueryState.jsx';

export default function Clients() {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
    const { token, user } = useAuthContext();
    const [searchParams, setSearchParams] = useSearchParams();

    const [clients, setClients] = useState([]);
    const [clientBillings, setClientBillings] = useState({});
    const [loading, setLoading] = useState(true);
    const [listError, setListError] = useState('');
    const [reloadList, setReloadList] = useState(0);
    const [errorMessage, setErrorMessage] = useState('');
    const [detailLoading, setDetailLoading] = useState(false);

    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
    const [selectedClientCode, setSelectedClientCode] = useState('');
    const [searchReset, setSearchReset] = useState(0);
    const [suggestions, setSuggestions] = useState([]);
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalClients, setTotalClients] = useState(0);

    const [selectedCountry, setSelectedCountry] = useState(null);
    const [selectedProvince, setSelectedProvince] = useState(null);
    const [sortByBilling, setSortByBilling] = useState(false);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [onlyOwnClients, setOnlyOwnClients] = useState(false);

    // codrepre identifica al comercial; codrepres contiene su equipo.
    // Solo se ofrece el botón si hay otro representante autorizado a su cargo.
    const ownRepresentative = String(user?.codrepre || '').trim();
    const teamRepresentatives = Array.isArray(user?.codrepres)
        ? user.codrepres
        : String(user?.codrepres || '').replace(/[{}"]/g, '').split(',');
    const hasTeamRepresentatives = Boolean(
        ['comercial', 'ventas'].includes(String(user?.role || '').toLowerCase())
        && String(user?.username || '').trim().toUpperCase() !== 'DECOANDYOU'
        && ownRepresentative
        && teamRepresentatives.some((code) => String(code || '').trim() && String(code).trim() !== ownRepresentative)
    );
    const portfolioView = hasTeamRepresentatives && onlyOwnClients ? 'propia' : 'equipo';

    const [modalVisible, setModalVisible] = useState(false);
    const [selectedClientDetails, setSelectedClientDetails] = useState(null);
    const [ownershipCheckOpen, setOwnershipCheckOpen] = useState(false);
    const [modalInitialTab, setModalInitialTab] = useState('info');

    const detailRequestRef = useRef(null);
    useEffect(() => {
        setDetailLoading(false);
        return () => detailRequestRef.current?.abort();
    }, [token, portfolioView, user?.id]);
    useEffect(() => {
        setErrorMessage('');
        setModalVisible(false);
        setSelectedClientDetails(null);
    }, [user?.id, portfolioView]);

    useEffect(() => {
        const country = searchParams.get('codpais');
        const provinceCode = searchParams.get('codprov');

        const province = provinces.find((item) => item.value === provinceCode) || null;
        const effectiveCountry = country || (province ? 'ES' : null);
        setSelectedCountry(effectiveCountry);
        setSelectedProvince(effectiveCountry === 'ES' ? province : null);
        setCurrentPage(1);
    }, [searchParams]);

    useEffect(() => {
        const timeoutId = window.setTimeout(() => {
            setDebouncedSearchTerm(searchTerm.trim());
            setCurrentPage(1);
        }, 300);

        return () => window.clearTimeout(timeoutId);
    }, [searchTerm]);

    useEffect(() => {
        if (sortByBilling) {
            setSortByBilling(false);
            setCurrentPage(1);
        }
    }, [searchTerm, selectedCountry, selectedProvince, itemsPerPage]);

    useEffect(() => {
        const controller = new AbortController();

        const fetchAll = async () => {
            setLoading(true);
            setListError('');
            setErrorMessage('');

            try {
                let url = `${import.meta.env.VITE_API_BASE_URL}/api/clients?page=${currentPage}&limit=${itemsPerPage}`;
                if (sortByBilling) url = url.replace('/api/clients', '/api/clients/billing');
                if (selectedClientCode) url += `&cliente=${encodeURIComponent(selectedClientCode)}`;
                else if (debouncedSearchTerm) url += `&query=${encodeURIComponent(debouncedSearchTerm)}`;
                if (selectedCountry) url += `&codpais=${selectedCountry}`;
                if (selectedProvince) url += `&codprovi=${selectedProvince.value}`;
                if (portfolioView === 'propia') url += '&cartera=propia';

                const response = await fetch(url, {
                    headers: { Authorization: `Bearer ${token}` },
                    signal: controller.signal,
                });

                if (!response.ok) throw new Error('No se han podido cargar los clientes.');

                const data = await response.json();
                if (controller.signal.aborted) return;
                const currentClients = data.clients || [];
                setClients(currentClients);
                setTotalClients(data.total || currentClients.length || 0);

                // El servidor devuelve los importes por cliente en la misma respuesta
                // ya filtrada por cartera y permisos H/HH: evita N llamadas adicionales.
                if (!controller.signal.aborted) {
                    setClientBillings(Object.fromEntries(currentClients.map((client) => [
                        client.codclien,
                        Number(client.total_billing) || 0,
                    ])));
                }
            } catch (error) {
                if (!controller.signal.aborted && error?.name !== 'AbortError') {
                    console.error(error);
                    setListError('No se han podido cargar los clientes.');
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        fetchAll();

        return () => controller.abort();
    }, [
        token,
        currentPage,
        itemsPerPage,
        debouncedSearchTerm,
        selectedClientCode,
        selectedCountry,
        selectedProvince,
        sortByBilling,
        portfolioView,
        reloadList,
    ]);

    const updateSearchParams = (updates) => {
        setSearchParams((current) => {
            const next = new URLSearchParams(current);
            Object.entries(updates).forEach(([key, value]) => {
                if (value) next.set(key, value);
                else next.delete(key);
            });
            return next;
        });
    };

    const handleClearFilters = () => {
        setSearchReset(value => value + 1);
        setSearchTerm('');
        setDebouncedSearchTerm('');
        setSelectedClientCode('');
        setSuggestions([]);
        setSelectedCountry(null);
        setSelectedProvince(null);
        setSortByBilling(false);
        setOnlyOwnClients(false);
        setCurrentPage(1);
        setSearchParams({});
    };

    const openClientDetails = async (clientCode, initialTab = 'info') => {
        detailRequestRef.current?.abort();
        setErrorMessage('');
        const controller = new AbortController();
        detailRequestRef.current = controller;
        setDetailLoading(true);
        try {
            const response = await fetch(
                `${import.meta.env.VITE_API_BASE_URL}/api/clients/${encodeURIComponent(clientCode)}`,
                { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
            );

            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.message || 'No se ha podido cargar la ficha del cliente.');
            }

            if (controller.signal.aborted) return;
            setSelectedClientDetails(data);
            setModalInitialTab(initialTab);
            setModalVisible(true);
            setOwnershipCheckOpen(false);
        } catch (error) {
            if (!controller.signal.aborted) {
                console.error(error);
                setErrorMessage('No se ha podido cargar la ficha del cliente.');
            }
        } finally {
            if (detailRequestRef.current === controller) {
                detailRequestRef.current = null;
                if (!controller.signal.aborted) setDetailLoading(false);
            }
        }
    };

    const totalPages = Math.max(1, Math.ceil(totalClients / itemsPerPage));
    const startItem = totalClients ? (currentPage - 1) * itemsPerPage + 1 : 0;
    const endItem = totalClients ? Math.min(startItem + itemsPerPage - 1, totalClients) : 0;
    const hasActiveFilters = Boolean(searchTerm || selectedCountry || selectedProvince || sortByBilling || portfolioView === 'propia');

    return (
        <PageShell maxWidth="max-w-[1800px]" className="mt-16 sm:mt-20 clients-directory cjm-phase5b-clientes">
            <LocalizedElement><PageHeader
                eyebrow="CRM · Comercial"
                title="Gestión de clientes"
                description="Busca un cliente y consulta su ficha o los pedidos pendientes."
                icon={FiUsers}
                actions={(
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <button
                            type="button"
                            onClick={() => setOwnershipCheckOpen(true)}
                            className="cjm-primary-button min-h-11 rounded-xl px-4 text-sm font-semibold"
                        >
                            <FiShield aria-hidden="true" />
                            <TranslatedText>Comprobar cliente</TranslatedText>
                        </button>
                        <span className="cjm-brand-chip px-3 py-2 text-sm font-semibold">
                            <span className="cjm-brand-dot" aria-hidden="true" />
                            {loading || listError ? '—' : totalClients} <TranslatedText>cliente</TranslatedText>{totalClients === 1 ? '' : 's'}
                        </span>
                    </div>
                )}
            /></LocalizedElement>

            <LocalizedElement><section className="cjm-toolbar mt-5 space-y-4 sm:mt-6" aria-label="Filtros de clientes">
                {hasTeamRepresentatives && (
                    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--cjm-border)] bg-[var(--cjm-surface-muted)] p-3">
                        <button
                            type="button"
                            aria-pressed={portfolioView === 'propia'}
                            onClick={() => {
                                setOnlyOwnClients((value) => !value);
                                setSelectedClientCode('');
                                setSearchTerm('');
                                setDebouncedSearchTerm('');
                                setCurrentPage(1);
                                setSuggestions([]);
                            }}
                            className={`${portfolioView === 'propia' ? 'cjm-primary-button' : 'cjm-secondary-button'} min-h-11 rounded-xl px-4 text-sm font-semibold`}
                        >
                            {portfolioView === 'propia' ? <FiUsers aria-hidden="true" /> : <FiUserCheck aria-hidden="true" />}
                            {portfolioView === 'propia' ? ptLabel("Ver equipo completo") : ptLabel("Solo mis clientes")}
                        </button>
                        <span className="cjm-muted text-sm">
                            {portfolioView === 'propia'
                                ? ptLabel("Mostrando únicamente los clientes asignados directamente a ti.")
                                : ptLabel("Mostrando tus clientes y los de tus representantes.")}
                        </span>
                    </div>
                )}
                <div className="clients-directory__search">
                    <SearchBar
                        key={`${portfolioView}-${selectedCountry || ""}-${selectedProvince?.value || ""}-${searchReset}`}
                        searchTerm={searchTerm}
                        setSearchTerm={(value) => { setSearchTerm(value); setSelectedClientCode(''); }}
                        suggestions={suggestions}
                        setSuggestions={setSuggestions}
                        handleSuggestionClick={(client) => {
                            setSearchTerm(client.razclien);
                            setSelectedClientCode(String(client.codclien).trim());
                            setCurrentPage(1);
                        }}
                        handleSearchEnter={() => setCurrentPage(1)}
                        debounceMs={250}
                        portfolioView={portfolioView}
                        country={selectedCountry}
                        province={selectedProvince?.value}
                        trustServerMatches
                    />
                </div>

                <div className="md:hidden">
                    <button
                        type="button"
                        onClick={() => setFiltersOpen((value) => !value)}
                        className="cjm-secondary-button w-full"
                        aria-expanded={filtersOpen}
                        aria-controls="cjm-clientes-filtros-avanzados"
                    >
                        <FiFilter aria-hidden="true" />
                        {filtersOpen ? ptLabel("Ocultar filtros y opciones") : ptLabel("Mostrar filtros y opciones")}
                        <FiChevronDown aria-hidden="true" className={`transition ${filtersOpen ? 'rotate-180' : ''}`} />
                    </button>
                </div>

                <div id="cjm-clientes-filtros-avanzados" className={`${filtersOpen ? 'grid' : 'hidden'} cjm-toolbar-group md:grid`}>
                    <label className="block">
                        <span className="cjm-control-label"><TranslatedText>País</TranslatedText></span>
                        <LocalizedElement><Select
                            inputId="cjm-clientes-pais"
                            instanceId="cjm-clientes-pais"
                            options={countryCodes}
                            getOptionLabel={(option) => ptLabel(option.label)}
                            value={countryCodes.find((option) => option.value === selectedCountry) || null}
                            onChange={(option) => {
                                const country = option?.value || null;
                                setSelectedCountry(country);
                                if (country !== 'ES') setSelectedProvince(null);
                                setSelectedClientCode('');
                                setSearchTerm('');
                                setDebouncedSearchTerm('');
                                setCurrentPage(1);
                                updateSearchParams({ codpais: country, ...(country !== 'ES' ? { codprov: null } : {}) });
                            }}
                            placeholder="Todos los países"
                            isClearable
                            classNamePrefix="cjm-select"
                        /></LocalizedElement>
                    </label>

                    <label className="block">
                        <span className="cjm-control-label"><TranslatedText>Provincia</TranslatedText></span>
                        <LocalizedElement><Select
                            inputId="cjm-clientes-provincia"
                            instanceId="cjm-clientes-provincia"
                            options={provinces}
                            value={selectedProvince}
                            isDisabled={Boolean(selectedCountry && selectedCountry !== 'ES')}
                            onChange={(option) => {
                                setSelectedProvince(option || null);
                                if (option) setSelectedCountry('ES');
                                setSelectedClientCode('');
                                setSearchTerm('');
                                setDebouncedSearchTerm('');
                                setCurrentPage(1);
                                updateSearchParams({ codprov: option?.value || null, ...(option ? { codpais: 'ES' } : {}) });
                            }}
                            placeholder="Todas las provincias"
                            isClearable
                            classNamePrefix="cjm-select"
                        /></LocalizedElement>
                    </label>

                    <label className="block">
                        <span className="cjm-control-label"><TranslatedText>Resultados por página</TranslatedText></span>
                        <select
                            value={itemsPerPage}
                            onChange={(event) => {
                                setItemsPerPage(Number(event.target.value));
                                setCurrentPage(1);
                            }}
                            className="cjm-input min-h-11 rounded-xl px-3 py-2"
                        >
                            {[10, 25, 50].map((amount) => (
                                <option key={amount} value={amount}>{amount} <TranslatedText>clientes</TranslatedText></option>
                            ))}
                        </select>
                    </label>

                    <div className="flex flex-col justify-end gap-2 sm:flex-row md:col-span-2 lg:col-span-1">
                        <button
                            type="button"
                            onClick={() => {
                                setSortByBilling((value) => !value);
                                setCurrentPage(1);
                            }}
                            aria-pressed={sortByBilling}
                            className={`w-full ${sortByBilling ? 'cjm-primary-button' : 'cjm-secondary-button'}`}
                        >
                            <FiTrendingUp aria-hidden="true" />
                            {sortByBilling ? ptLabel("Ordenado por facturación") : ptLabel("Ordenar por facturación")}
                        </button>

                        <button
                            type="button"
                            onClick={handleClearFilters}
                            disabled={!hasActiveFilters}
                            className="cjm-ghost-button w-full"
                        >
                            <FiRotateCcw aria-hidden="true" />{"" + ptLabel("Limpiar") + " "}</button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cjm-border)] pt-3">
                    <p className="cjm-muted text-sm" role="status">
                        <TranslatedText>Mostrando</TranslatedText> <strong className="app-text">{loading || listError ? '—' : `${startItem}–${endItem}`}</strong> <TranslatedText>de</TranslatedText>{' '}
                        <strong className="app-text">{loading || listError ? '—' : totalClients}</strong>
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                        {hasActiveFilters && <span className="cjm-badge"><TranslatedText>Filtros activos</TranslatedText></span>}
                        {sortByBilling && <span className="cjm-badge"><TranslatedText>Orden por facturación</TranslatedText></span>}
                        {portfolioView === 'propia' && <span className="cjm-badge">{"" + ptLabel("Solo mis clientes") + ""}</span>}
                    </div>
                </div>
            </section></LocalizedElement>

            {detailLoading && <div className="cjm-toolbar mt-3" role="status"><TranslatedText>Cargando ficha del cliente…</TranslatedText></div>}
            {errorMessage && <QueryError message={errorMessage} />}

            <section className="mt-5 sm:mt-6">
                {loading ? (
                    <QueryLoading message={uiPt("Cargando clientes…")} />
                ) : listError ? (
                    <QueryError message={listError} onRetry={() => setReloadList(value => value + 1)} />
                ) : (
                    <ClientTable
                        clients={clients}
                        clientBillings={clientBillings}
                        getClientColor={(billing) => (
                            billing <= 1000 ? 'bg-yellow-400'
                                : billing <= 3000 ? 'bg-orange-400'
                                    : billing <= 5000 ? 'bg-emerald-500'
                                        : 'bg-[#6D8DB3]'
                        )}
                        handleClientClick={(clientCode) => openClientDetails(clientCode, 'info')}
                        onOpenPendingOrders={(clientCode) => openClientDetails(clientCode, 'pending')}
                        setClients={setClients}
                        onClearFilters={hasActiveFilters ? handleClearFilters : undefined}
                    />
                )}

                {!loading && !listError && totalPages > 1 && (
                    <PaginationControls
                        currentPage={currentPage}
                        handlePageChange={setCurrentPage}
                        totalPages={totalPages}
                    />
                )}
            </section>

            <ClientOwnershipCheck
                open={ownershipCheckOpen}
                onClose={() => setOwnershipCheckOpen(false)}
                onOpenOwnClient={openClientDetails}
            />

            {modalVisible && (
                <ClientModal
                    modalVisible={modalVisible}
                    selectedClientDetails={selectedClientDetails}
                    closeModal={() => { detailRequestRef.current?.abort(); setDetailLoading(false); setModalVisible(false); }}
                    updateClientBilling={() => {}}
                    initialTab={modalInitialTab}
                />
            )}
        </PageShell>
    );
}
