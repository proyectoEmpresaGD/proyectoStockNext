import { usePortugueseLabel as useUiPortuguese } from "../i18n/LanguageContext.jsx";
import { usePortugueseLabel } from '../i18n/LanguageContext.jsx';
import { startNonOverlappingPoll } from '../utils/nonOverlappingPoll.js';
import { filterReservas, buildReservasRapidas, buildTejidosReservados, summarizeReservas } from '../features/reservas/reservasSelectors.js';
import {
    SEARCH_FETCH_LIMIT,
    RESERVAS_NEW_REFRESH_INTERVAL_MS,
    emptyProductRequest,
    emptyReserva,
    getTodayInputDate,
    getMaxReservaVencimientoDate,
    getUserLabel,
    getUserRole,
    formatDate,
    toInputDate,
    isReservaActiva,
    normalizeNumber,
    escapeHtml,
    getClienteLabel,
    getSelectedLotsTotal,
    allocateLotsByQuantity,
    groupReservaProductsForEdit
} from '../features/reservas/reservasDomain.js';
import { translateCurrent } from '../i18n/translations.js';
import LocalizedElement from '../i18n/LocalizedElement.jsx';
import TranslatedText from '../i18n/TranslatedText.jsx';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QueryLoading, QueryError } from '../common/QueryState.jsx';
import EmptyState from '../common/EmptyState.jsx';
import PageShell from '../common/PageShell.jsx';
import PageHeader from '../common/PageHeader.jsx';
import { Layers3, PlusCircle } from 'lucide-react';
import { useAuthContext } from '../Auth/AuthContext.jsx';
import { reservasClient } from '../services/reservasClient.js';
import ClientSearchBar from '../components/clientes/SearchBarClients.jsx';
import ProductSearchBar from '../components/productos/SearchBar.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';

let rowSequence = 0;
const newProductRow = (product = emptyProductRequest) => ({...product, rowKey: ++rowSequence});
const newReservation = () => ({...emptyReserva, fechareserva: getTodayInputDate(), productos: [newProductRow()]});

function ReservasTejido() {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
    const { token, user } = useAuthContext();

    const currentUserLabel = getUserLabel(user);
    const currentUserRole = getUserRole(user);
    const isAlmacenUser = ['almacen', 'compras'].includes(currentUserRole);

    const [reservas, setReservas] = useState([]);
    const [form, setForm] = useState(newReservation);
    const [activeView, setActiveView] = useState(() => (isAlmacenUser ? 'tejidos' : 'gestion'));

    const [editingId, setEditingId] = useState(null);
    const [editingVersion, setEditingVersion] = useState(null);
    const [editingCreator, setEditingCreator] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [showOnlyActive, setShowOnlyActive] = useState(true);
    const [loading, setLoading] = useState(true);
    const [listError, setListError] = useState(false);
    const listRequest = useRef(null);
    const listRevision = useRef(0);
    const saveLock = useRef(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [reservationToDelete, setReservationToDelete] = useState(null);
    const [deletingReservation, setDeletingReservation] = useState(false);
    const deleteReservationLock = useRef(false);

    const [clientSearchTerm, setClientSearchTerm] = useState('');
    const [clientSuggestions, setClientSuggestions] = useState([]);

    const [productSearchTerms, setProductSearchTerms] = useState({});
    const [productSuggestions, setProductSuggestions] = useState({});
    const [lotesByProductLine, setLotesByProductLine] = useState({});
    const [loadingLotesLine, setLoadingLotesLine] = useState(null);

    const productSuggestAbortRef = useRef({});
    const lotAbortRef = useRef({});
    const abortProductRequests = () => {
        Object.values(productSuggestAbortRef.current).forEach(c => c.abort());
        Object.values(lotAbortRef.current).forEach(c => c.abort());
        productSuggestAbortRef.current = {}; lotAbortRef.current = {};
        setLoadingLotesLine(null);
    };
    const formReservaRef = useRef(null);

    const loadReservas = useCallback(async () => {
        if (!token) return;

        listRequest.current?.abort();
        listRevision.current++;
        const controller = new AbortController();
        listRequest.current = controller;
        try {
            setLoading(true);
            setListError(false);
            const data = await reservasClient.getReservas({ token, signal: controller.signal });
            if (controller.signal.aborted) return;
            if (!Array.isArray(data)) throw new Error('Invalid reservations response');
            setReservas(data);
        } catch (err) {
            if (!controller.signal.aborted) setListError(true);
        } finally {
            if (!controller.signal.aborted) {
                listRequest.current = null;
                setLoading(false);
            }
        }
    }, [token]);

    const refreshReservationsQuietly = useCallback(async (signal) => {
        if (!token || loading || saveLock.current || deleteReservationLock.current || listRequest.current) return;
        const revision = listRevision.current;
        try {
            const data = await reservasClient.getReservas({ token, signal });
            if (signal.aborted || revision !== listRevision.current || listRequest.current || saveLock.current || deleteReservationLock.current) return;
            if (!Array.isArray(data)) throw new Error('Invalid reservations response');
            setReservas(data);
            setListError(false);
        } catch (err) {
            if (!signal.aborted && revision === listRevision.current && !listRequest.current) setListError(true);
        }
    }, [token, loading]);

    useEffect(() => {
        if (!editingId) return;

        window.requestAnimationFrame(() => {
            formReservaRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
            });
        });
    }, [editingId, activeView]);

    useEffect(() => {
        loadReservas();
        return () => listRequest.current?.abort();
    }, [loadReservas]);

    useEffect(() => {
        if (isAlmacenUser) {
            setActiveView('tejidos');
        }
    }, [isAlmacenUser]);

    useEffect(() => {
        return startNonOverlappingPoll(refreshReservationsQuietly, {
            intervalMs: RESERVAS_NEW_REFRESH_INTERVAL_MS,
            isVisible: () => !document.hidden,
        });
    }, [refreshReservationsQuietly]);

    useEffect(() => {
        return () => {
            Object.values(productSuggestAbortRef.current).forEach(controller => controller.abort());
            Object.values(lotAbortRef.current).forEach(controller => controller.abort());
        };
    }, []);

    const resetForm = () => {
        abortProductRequests();
        setEditingId(null);
        setEditingVersion(null);
        setEditingCreator(null);
        setForm(newReservation());
        setClientSearchTerm('');
        setClientSuggestions([]);
        setProductSearchTerms({});
        setProductSuggestions({});
        setLotesByProductLine({});
    };

    const handleMainChange = (event) => {
        const { name, value } = event.target;

        setForm((prev) => ({
            ...prev,
            [name]: value,
        }));
    };

    const handleClientSuggestionClick = (client) => {
        setForm((prev) => ({
            ...prev,
            codcliente: client.codclien || client.codcliente || '',
            razclien: client.razclien || '',
        }));

        setClientSearchTerm(client.razclien || client.codclien || '');
    };

    const handleClientSearchEnter = () => {
        return null;
    };

    const isValidProduct = useCallback((product) => {
        const codmarca = String(product?.codmarca || '').trim().toUpperCase();
        const desprodu = String(product?.desprodu || '');

        return (
            ['ARE', 'FLA', 'CJM', 'HAR', 'BAS'].includes(codmarca) &&
            !/^(PORTADA|KIT|COMPOSICION ESPECIAL|COLECCIÓN|CUTTING|QUALITY|ALFOMBRA|ANUNCIADA|MULETON|ATLAS|ALQUILER|CALCUTA C35|TAPILLA|LÁMINA|ACCESORIOS MUESTRARIOS|CONTRAPORTADA|ALFOMBRAS|AGARRADERAS|ARRENDAMIENTOS INTRACOMUNITARIOS|\d+)/i.test(
                desprodu
            ) &&
            !/(FUERA DE COLECCION|FUERA DE COLECCIÓN)/i.test(desprodu)
        );
    }, []);

    const fuzzyFilterProduct = useCallback((product, term) => {
        const haystack = `${product?.codprodu || ''} ${product?.desprodu || ''}`.toLowerCase();

        return String(term || '')
            .toLowerCase()
            .split(' ')
            .filter(Boolean)
            .every((piece) => haystack.includes(piece));
    }, []);

    const fetchProductSuggestions = useCallback(
        async ({ index, value }) => {
            const cleanValue = String(value || '').trim();

            productSuggestAbortRef.current[index]?.abort();
            if (cleanValue.length < 3 || !token) {
                setProductSuggestions((prev) => ({
                    ...prev,
                    [index]: [],
                }));
                return;
            }

            productSuggestAbortRef.current[index]?.abort?.();

            const controller = new AbortController();
            productSuggestAbortRef.current[index] = controller;

            try {
                const response = await fetch(
                    `${import.meta.env.VITE_API_BASE_URL}/api/products/search?query=${encodeURIComponent(
                        cleanValue
                    )}&limit=${SEARCH_FETCH_LIMIT}`,
                    {
                        headers: { Authorization: `Bearer ${token}` },
                        signal: controller.signal,
                    }
                );

                if (!response.ok) throw new Error('Error buscando productos.');

                const data = await response.json();
                if (controller.signal.aborted) return;

                const suggestions = Array.isArray(data)
                    ? data.filter(isValidProduct).filter((product) => fuzzyFilterProduct(product, cleanValue))
                    : [];

                setProductSuggestions((prev) => ({
                    ...prev,
                    [index]: suggestions,
                }));
            } catch (err) {
                if (controller.signal.aborted || err?.name === 'AbortError') return;

                setProductSuggestions((prev) => ({
                    ...prev,
                    [index]: [],
                }));
            }
        },
        [token, isValidProduct, fuzzyFilterProduct]
    );

    const loadLotesForProductLine = async ({ index, codprodu }) => {
        const cleanCodprodu = String(codprodu || '').trim().toUpperCase();

        if (!cleanCodprodu) {
            setError(translateCurrent('Selecciona primero un producto para cargar sus lotes.'));
            return;
        }

        lotAbortRef.current[index]?.abort();
        const controller = new AbortController();
        lotAbortRef.current[index] = controller;
        try {
            setLoadingLotesLine(index);
            setLotesByProductLine(prev => ({...prev, [index]: []}));
            setError('');

            const lotes = await reservasClient.getLotesDisponibles({
                token,
                codprodu: cleanCodprodu, excludeId: editingId, signal: controller.signal,
            });
            if (controller.signal.aborted) return;

            const safeLotes = Array.isArray(lotes) ? lotes : [];

            setLotesByProductLine((prev) => ({
                ...prev,
                [index]: safeLotes,
            }));
        } catch (err) {
            if (!controller.signal.aborted) setError(err.message || 'No se pudieron cargar los lotes del producto.');
        } finally {
            if (!controller.signal.aborted && lotAbortRef.current[index] === controller) setLoadingLotesLine(current => current === index ? null : current);
        }
    };

    const handleProductSearchInputChange = (index, event) => {
        lotAbortRef.current[index]?.abort();
        setLoadingLotesLine(current => current === index ? null : current);
        const value = String(event.target.value || '').toUpperCase();

        setProductSearchTerms((prev) => ({
            ...prev,
            [index]: value,
        }));

        setForm((prev) => ({
            ...prev,
            productos: prev.productos.map((producto, productIndex) =>
                productIndex === index
                    ? {
                        ...producto,
                        codprodu: '',
                        desprodu: '',
                        selectedLots: [],
                    }
                    : producto
            ),
        }));

        setLotesByProductLine((prev) => ({
            ...prev,
            [index]: [],
        }));

        fetchProductSuggestions({ index, value });
    };

    const handleProductSuggestionClick = async (index, product) => {
        productSuggestAbortRef.current[index]?.abort();
        lotAbortRef.current[index]?.abort();
        setLotesByProductLine(prev => ({...prev, [index]: []}));
        const codprodu = String(product?.codprodu || '').trim().toUpperCase();
        const desprodu = product?.desprodu || '';

        setProductSearchTerms((prev) => ({
            ...prev,
            [index]: `${codprodu} - ${desprodu}`,
        }));

        setProductSuggestions((prev) => ({
            ...prev,
            [index]: [],
        }));

        setForm((prev) => ({
            ...prev,
            productos: prev.productos.map((producto, productIndex) =>
                productIndex === index
                    ? {
                        ...producto,
                        codprodu,
                        desprodu,
                        selectedLots: [],
                    }
                    : producto
            ),
        }));

        await loadLotesForProductLine({
            index,
            codprodu,
        });
    };

    const handleProductSearchKeyPress = (index, event) => {
        if (event.key !== 'Enter') return;

        event.preventDefault();

        const suggestions = productSuggestions[index] || [];

        if (suggestions.length > 0) {
            handleProductSuggestionClick(index, suggestions[0]);
            return;
        }

        setError(translateCurrent('Selecciona un producto de la lista de sugerencias.'));
    };

    const handleMetrosSolicitadosChange = (index, value) => {
        setForm((prev) => ({
            ...prev,
            productos: prev.productos.map((producto, productIndex) =>
                productIndex === index
                    ? {
                        ...producto,
                        metrosSolicitados: value,
                        selectedLots: [],
                    }
                    : producto
            ),
        }));
    };

    const handleManualLotMetersChange = (productIndex, lotIndex, value) => {
        setForm((prev) => ({
            ...prev,
            productos: prev.productos.map((producto, currentProductIndex) => {
                if (currentProductIndex !== productIndex) return producto;

                return {
                    ...producto,
                    selectedLots: producto.selectedLots.map((lote, currentLotIndex) =>
                        currentLotIndex === lotIndex
                            ? {
                                ...lote,
                                stockreservado: value,
                            }
                            : lote
                    ),
                };
            }),
        }));
    };

    const handleRemoveSelectedLot = (productIndex, lotIndex) => {
        setForm((prev) => ({
            ...prev,
            productos: prev.productos.map((producto, currentProductIndex) => {
                if (currentProductIndex !== productIndex) return producto;

                return {
                    ...producto,
                    selectedLots: producto.selectedLots.filter(
                        (_, currentLotIndex) => currentLotIndex !== lotIndex
                    ),
                };
            }),
        }));
    };

    const handleSelectLotManually = (productIndex, lote) => {
        const producto = form.productos[productIndex];
        const metrosSolicitados = normalizeNumber(producto?.metrosSolicitados);
        const selectedLots = producto?.selectedLots || [];

        if (!producto?.codprodu) {
            setError(translateCurrent('Selecciona primero un producto.'));
            return;
        }

        if (metrosSolicitados <= 0) {
            setError(translateCurrent('Introduce primero los metros que quieres reservar.'));
            return;
        }

        const alreadySelected = selectedLots.some(
            (selectedLot) =>
                String(selectedLot.codlote).trim() === String(lote.codlote).trim()
        );

        if (alreadySelected) {
            setError(translateCurrent('El lote {batch} ya está seleccionado.', { batch: lote.codlote }));
            return;
        }

        const selectedTotal = getSelectedLotsTotal(selectedLots);
        const remainingMeters = Number((metrosSolicitados - selectedTotal).toFixed(2));

        if (remainingMeters <= 0) {
            setError(translateCurrent('Ya tienes asignados todos los metros solicitados.'));
            return;
        }

        const stockDisponible = normalizeNumber(lote.stockdisponible);
        const metersFromLot = Math.min(remainingMeters, stockDisponible);

        if (metersFromLot <= 0) {
            setError(translateCurrent('El lote {batch} no tiene stock disponible.', { batch: lote.codlote }));
            return;
        }

        setError('');

        setForm((prev) => ({
            ...prev,
            productos: prev.productos.map((item, currentProductIndex) =>
                currentProductIndex === productIndex
                    ? {
                        ...item,
                        selectedLots: [
                            ...item.selectedLots,
                            {
                                codlote: lote.codlote,
                                stockreservado: Number(metersFromLot.toFixed(2)),
                                stockdisponible: stockDisponible,
                                stocktotal: normalizeNumber(lote.stocktotal),
                                stockreservadoPrevio: normalizeNumber(lote.stockreservado),
                            },
                        ],
                    }
                    : item
            ),
        }));
    };

    const handleAutoAllocate = (index) => {
        const producto = form.productos[index];
        const lotes = lotesByProductLine[index] || [];

        if (!producto?.codprodu) {
            setError(translateCurrent('Selecciona primero un producto.'));
            return;
        }

        if (!producto?.metrosSolicitados || normalizeNumber(producto.metrosSolicitados) <= 0) {
            setError(translateCurrent('Introduce primero los metros que quieres reservar.'));
            return;
        }

        if (lotes.length === 0) {
            setError(translateCurrent('Carga primero los lotes disponibles del producto.'));
            return;
        }

        const selectedLots = allocateLotsByQuantity({
            lotes,
            metrosSolicitados: producto.metrosSolicitados,
        });

        setError('');

        setForm((prev) => ({
            ...prev,
            productos: prev.productos.map((item, productIndex) =>
                productIndex === index
                    ? {
                        ...item,
                        selectedLots,
                    }
                    : item
            ),
        }));
    };

    const addProductLine = () => {
        setForm((prev) => ({
            ...prev,
            productos: [...prev.productos, newProductRow()],
        }));
    };

    const removeProductLine = (index) => {
        abortProductRequests();
        const removeIndex = (prev) => Object.fromEntries(Object.entries(prev)
            .filter(([key]) => Number(key) !== index)
            .map(([key,value]) => [Number(key) > index ? Number(key)-1 : Number(key), value]));
        setForm(prev => ({...prev, productos: prev.productos.length === 1
            ? [newProductRow()] : prev.productos.filter((_, productIndex) => productIndex !== index)}));
        setProductSearchTerms(removeIndex);
        setProductSuggestions({});
        setLotesByProductLine(removeIndex);
    };

    const handleEdit = (reserva) => {
        abortProductRequests();
        setProductSuggestions({});
        const productos = groupReservaProductsForEdit(reserva.productos).map(newProductRow);
        setEditingVersion(reserva.version);
        setEditingCreator(reserva.usuario);

        setEditingId(reserva.idreserva);
        setActiveView('gestion');

        setForm({
            codcliente: reserva.codcliente || '',
            razclien: reserva.razclien || '',
            descripcion: reserva.descripcion || '',
            fechareserva: toInputDate(reserva.fechareserva),
            fechavencimientoreserva: toInputDate(reserva.fechavencimientoreserva),
            seriepedventa: reserva.seriepedventa || '',
            npedventa: reserva.npedventa || '',
            productos,
        });

        setClientSearchTerm(reserva.razclien || reserva.codcliente || '');
        setClientSuggestions([]);
        setLotesByProductLine({});

        const nextProductSearchTerms = {};

        productos.forEach((producto, index) => {
            nextProductSearchTerms[index] = producto.desprodu
                ? `${producto.codprodu} - ${producto.desprodu}`
                : producto.codprodu;
        });

        setProductSearchTerms(nextProductSearchTerms);
    };

    const buildPayload = () => ({
        version: editingVersion,
        codcliente: form.codcliente,
        descripcion: form.descripcion,
        fechareserva: form.fechareserva,
        fechavencimientoreserva: form.fechavencimientoreserva,
        seriepedventa: form.seriepedventa || null,
        npedventa: form.npedventa || null,
        productos: form.productos.flatMap((producto) =>
            producto.selectedLots
                .filter((lote) => lote.codlote && normalizeNumber(lote.stockreservado) > 0)
                .map((lote) => ({
                    codprodu: producto.codprodu,
                    lotereservado: lote.codlote,
                    stockreservado: normalizeNumber(lote.stockreservado),
                }))
        ),
    });

    const validateForm = () => {
        if (!form.codcliente.trim()) return 'Selecciona un cliente.';
        if (!form.fechareserva) return 'La fecha de reserva es obligatoria.';
        if (!form.fechavencimientoreserva) return 'La fecha de vencimiento es obligatoria.';

        const today = getTodayInputDate();
        const maxVencimiento = getMaxReservaVencimientoDate();

        if (form.fechavencimientoreserva < today) {
            return 'La fecha de vencimiento no puede ser anterior a hoy.';
        }

        if (form.fechavencimientoreserva > maxVencimiento) {
            return 'La fecha de vencimiento no puede ser superior a 14 días desde hoy.';
        }

        if (new Date(form.fechavencimientoreserva) < new Date(form.fechareserva)) {
            return 'La fecha de vencimiento no puede ser anterior a la fecha de reserva.';
        }

        const productosValidos = form.productos.filter(
            (producto) =>
                producto.codprodu ||
                producto.metrosSolicitados ||
                producto.selectedLots.length > 0
        );

        if (productosValidos.length === 0) return 'La reserva debe tener al menos un producto.';

        const usedLots = new Map();
        for (const producto of productosValidos) {
            if (!producto.codprodu.trim()) {
                return 'Todas las líneas deben tener un producto seleccionado.';
            }

            if (!producto.metrosSolicitados || normalizeNumber(producto.metrosSolicitados) <= 0) {
                return 'Todas las líneas deben tener metros solicitados mayores que 0.';
            }

            if (!producto.selectedLots.length) {
                return `El producto ${producto.codprodu} debe tener al menos un lote asignado.`;
            }

            const totalAsignado = getSelectedLotsTotal(producto.selectedLots);
            const totalSolicitado = normalizeNumber(producto.metrosSolicitados);

            if (Number(totalAsignado.toFixed(2)) !== Number(totalSolicitado.toFixed(2))) {
                return `El producto ${producto.codprodu} tiene ${totalSolicitado.toFixed(
                    2
                )} m solicitados, pero solo ${totalAsignado.toFixed(2)} m asignados a lotes.`;
            }

            for (const lote of producto.selectedLots) {
                if (!lote.codlote) return `El producto ${producto.codprodu} tiene una línea sin lote.`;

                if (normalizeNumber(lote.stockreservado) <= 0) {
                    return `El lote ${lote.codlote} debe tener metros mayores que 0.`;
                }

                const lotKey = JSON.stringify([producto.codprodu.trim().toUpperCase(), String(lote.codlote).trim()]);
                const totalLot = (usedLots.get(lotKey) || 0) + normalizeNumber(lote.stockreservado);
                usedLots.set(lotKey, totalLot);
                if (
                    lote.stockdisponible !== null &&
                    lote.stockdisponible !== undefined &&
                    Number(totalLot.toFixed(2)) > normalizeNumber(lote.stockdisponible)
                ) {
                    return `El lote ${lote.codlote} no tiene metros suficientes.`;
                }
            }
        }

        return null;
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (saveLock.current) return;
        saveLock.current = true;

        try {
            setSaving(true);
            setError('');

            const validationError = validateForm();

            if (validationError) {
                setError(validationError);
                return;
            }

            const payload = buildPayload();

            if (editingId) {
                await reservasClient.updateReserva({
                    token,
                    idreserva: editingId,
                    reserva: payload,
                });
            } else {
                await reservasClient.createReserva({
                    token,
                    reserva: payload,
                });
            }

            resetForm();
            await loadReservas();
        } catch (err) {
            setError(err.message || 'No se pudo guardar la reserva.');
        } finally {
            saveLock.current = false;
            setSaving(false);
        }
    };

    const handleDelete = (idreserva) => {
        if (!deleteReservationLock.current) setReservationToDelete({idreserva, version: reservas.find(r => r.idreserva === idreserva)?.version});
    };

    const confirmDeleteReservation = async () => {
        const idreserva = reservationToDelete?.idreserva;
        if (!idreserva || deleteReservationLock.current) return;
        deleteReservationLock.current = true;
        setDeletingReservation(true);

        try {
            setError('');
            await reservasClient.deleteReserva({ token, idreserva, version: reservationToDelete.version });
            await loadReservas();

            if (editingId === idreserva) {
                resetForm();
            }
        } catch (err) {
            setError(err.message || 'No se pudo eliminar la reserva.');
        } finally {
            deleteReservationLock.current = false;
            setDeletingReservation(false);
            setReservationToDelete(null);
        }
    };

    const handlePrintReserva = (reserva) => {
        const productos = Array.isArray(reserva.productos) ? reserva.productos : [];
        const activa = isReservaActiva(reserva);

        const metrosReserva = productos.reduce(
            (total, producto) => total + normalizeNumber(producto.stockreservado),
            0
        );

        const pedidoVenta = reserva.npedventa
            ? `${reserva.seriepedventa ? `${reserva.seriepedventa}-` : ''}${reserva.npedventa}`
            : '—';

        const clienteLabel = getClienteLabel(reserva);

        const clienteCodigo = reserva.codcliente
            ? `<span class="field-extra">Código cliente: ${escapeHtml(reserva.codcliente)}</span>`
            : '';

        const productosRows = productos
            .map(
                (producto) => `
                    <tr>
                        <td>${escapeHtml(producto.codprodu || '—')}</td>
                        <td>${escapeHtml(producto.desprodu || '—')}</td>
                        <td>${escapeHtml(producto.lotereservado || '—')}</td>
                        <td class="number">${normalizeNumber(producto.stockreservado).toFixed(2)} m</td>
                    </tr>
                `
            )
            .join('');

        const printWindow = window.open('', '_blank', 'width=900,height=700');

        if (!printWindow) {
            setError(translateCurrent('No se pudo abrir la ventana de impresión. Revisa el bloqueo de ventanas emergentes.'));
            return;
        }

        printWindow.document.write(`
            <!doctype html>
            <html lang="es">
                <head>
                    <meta charset="utf-8" />
                    <title>Reserva ${escapeHtml(reserva.idreserva)}</title>
                    <style>
                        * { box-sizing: border-box; }

                        body {
                            margin: 0;
                            padding: 32px;
                            font-family: Arial, Helvetica, sans-serif;
                            color: #111827;
                            background: #ffffff;
                        }

                        .document {
                            max-width: 900px;
                            margin: 0 auto;
                        }

                        .header {
                            display: flex;
                            justify-content: space-between;
                            gap: 24px;
                            border-bottom: 3px solid #2563eb;
                            padding-bottom: 18px;
                            margin-bottom: 24px;
                        }

                        .title {
                            margin: 0;
                            font-size: 28px;
                            color: #111827;
                        }

                        .subtitle {
                            margin: 6px 0 0;
                            color: #6b7280;
                            font-size: 14px;
                        }

                        .status {
                            display: inline-block;
                            padding: 8px 14px;
                            border-radius: 999px;
                            font-size: 13px;
                            font-weight: 700;
                            color: ${activa ? '#047857' : '#b91c1c'};
                            background: ${activa ? '#d1fae5' : '#fee2e2'};
                        }

                        .section {
                            border: 1px solid #e5e7eb;
                            border-radius: 14px;
                            padding: 18px;
                            margin-bottom: 18px;
                        }

                        .section-title {
                            margin: 0 0 14px;
                            font-size: 17px;
                            color: #111827;
                        }

                        .grid {
                            display: grid;
                            grid-template-columns: repeat(2, minmax(0, 1fr));
                            gap: 12px 24px;
                        }

                        .field-label {
                            display: block;
                            color: #6b7280;
                            font-size: 12px;
                            margin-bottom: 3px;
                        }

                        .field-value {
                            font-size: 15px;
                            font-weight: 700;
                        }

                        .field-extra {
                            display: block;
                            margin-top: 3px;
                            color: #6b7280;
                            font-size: 12px;
                            font-weight: 400;
                        }

                        .description {
                            margin-top: 14px;
                            padding: 12px;
                            border-radius: 10px;
                            background: #f9fafb;
                            color: #374151;
                            line-height: 1.5;
                        }

                        table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-top: 8px;
                            font-size: 14px;
                        }

                        th {
                            text-align: left;
                            background: #f3f4f6;
                            color: #374151;
                            padding: 10px;
                            border-bottom: 1px solid #d1d5db;
                        }

                        td {
                            padding: 10px;
                            border-bottom: 1px solid #e5e7eb;
                            vertical-align: top;
                        }

                        .number {
                            text-align: right;
                            font-weight: 700;
                        }

                        .total-box {
                            display: flex;
                            justify-content: flex-end;
                            margin-top: 16px;
                        }

                        .total {
                            min-width: 230px;
                            border-radius: 12px;
                            background: #eff6ff;
                            padding: 14px;
                            text-align: right;
                        }

                        .total-label {
                            color: #1d4ed8;
                            font-size: 13px;
                            font-weight: 700;
                        }

                        .total-value {
                            margin-top: 4px;
                            font-size: 24px;
                            font-weight: 800;
                            color: #1e40af;
                        }

                        .footer {
                            margin-top: 32px;
                            display: grid;
                            grid-template-columns: repeat(2, minmax(0, 1fr));
                            gap: 32px;
                        }

                        .signature {
                            padding-top: 42px;
                            border-top: 1px solid #9ca3af;
                            color: #6b7280;
                            font-size: 13px;
                            text-align: center;
                        }

                        .print-actions {
                            margin-bottom: 24px;
                            text-align: right;
                        }

                        .print-button {
                            border: 0;
                            border-radius: 10px;
                            background: #2563eb;
                            color: white;
                            padding: 10px 16px;
                            font-size: 14px;
                            font-weight: 700;
                            cursor: pointer;
                        }

                        @media print {
                            body { padding: 0; }
                            .print-actions { display: none; }
                            .document { max-width: none; }
                            .section { break-inside: avoid; }
                        }
                    </style>
                </head>

                <body>
                    <div class="document">
                        <div class="print-actions">
                            <button class="print-button" onclick="window.print()">${escapeHtml(translateCurrent('Imprimir reserva'))}</button>
                        </div>

                        <div class="header">
                            <div>
                                <h1 class="title">Reserva de tejido #${escapeHtml(reserva.idreserva)}</h1>
                                <p class="subtitle">Documento generado desde la App Stock</p>
                            </div>

                            <div>
                                <span class="status">${activa ? 'Reserva activa' : 'Reserva vencida'}</span>
                            </div>
                        </div>

                        <div class="section">
                            <h2 class="section-title">Datos de la reserva</h2>

                            <div class="grid">
                                <div>
                                    <span class="field-label">${escapeHtml(translateCurrent('Cliente'))}</span>
                                    <span class="field-value">
                                        ${escapeHtml(clienteLabel)}
                                        ${clienteCodigo}
                                    </span>
                                </div>

                                <div>
                                    <span class="field-label">Usuario</span>
                                    <span class="field-value">${escapeHtml(reserva.usuario || '—')}</span>
                                </div>

                                <div>
                                    <span class="field-label">${escapeHtml(translateCurrent('Fecha reserva'))}</span>
                                    <span class="field-value">${escapeHtml(formatDate(reserva.fechareserva))}</span>
                                </div>

                                <div>
                                    <span class="field-label">${escapeHtml(translateCurrent('Fecha vencimiento'))}</span>
                                    <span class="field-value">${escapeHtml(formatDate(reserva.fechavencimientoreserva))}</span>
                                </div>

                                <div>
                                    <span class="field-label">${escapeHtml(translateCurrent('Pedido venta'))}</span>
                                    <span class="field-value">${escapeHtml(pedidoVenta)}</span>
                                </div>

                                <div>
                                    <span class="field-label">${escapeHtml(translateCurrent('Estado'))}</span>
                                    <span class="field-value">${activa ? 'Activa' : 'Vencida'}</span>
                                </div>
                            </div>

                            ${reserva.descripcion
                ? `<div class="description"><strong>${escapeHtml(translateCurrent('Observaciones:'))}</strong><br />${escapeHtml(reserva.descripcion)}</div>`
                : ''
            }
                        </div>

                        <div class="section">
                            <h2 class="section-title">${escapeHtml(translateCurrent('Productos reservados'))}</h2>

                            <table>
                                <thead>
                                    <tr>
                                        <th>Producto</th>
                                        <th>${escapeHtml(translateCurrent('Descripción'))}</th>
                                        <th>${escapeHtml(translateCurrent('Lote'))}</th>
                                        <th class="number">${escapeHtml(translateCurrent('Metros'))}</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    ${productosRows ||
            `
                                        <tr>
                                            <td colspan="4">No hay productos asociados a esta reserva.</td>
                                        </tr>
                                    `
            }
                                </tbody>
                            </table>

                            <div class="total-box">
                                <div class="total">
                                    <div class="total-label">${escapeHtml(translateCurrent('Metros retenidos'))}</div>
                                    <div class="total-value">${metrosReserva.toFixed(2)} m</div>
                                </div>
                            </div>
                        </div>

                        <div class="footer">
                            <div class="signature">Firma almacén</div>
                            <div class="signature">Firma responsable</div>
                        </div>
                    </div>

                    <script>
                        window.onload = function () {
                            window.focus();
                        };
                    </script>
                </body>
            </html>
        `);

        printWindow.document.close();
    };

    const filteredReservas = useMemo(() => filterReservas(reservas, searchTerm, showOnlyActive), [reservas, searchTerm, showOnlyActive]);

    const reservasRapidas = useMemo(() => buildReservasRapidas(reservas, searchTerm, showOnlyActive), [reservas, searchTerm, showOnlyActive]);

    const tejidosReservados = useMemo(() => buildTejidosReservados(reservas, searchTerm, showOnlyActive), [reservas, searchTerm, showOnlyActive]);

    const resumen = useMemo(() => summarizeReservas(reservas), [reservas]);

    return (
        <>
        <PageShell maxWidth="max-w-[1400px]" className="reservas-modern cjm-phase5-reservas" variant="operational">
            <div className="space-y-6">
                <LocalizedElement><PageHeader
                    eyebrow="Operaciones · Stock"
                    title="Reservas de tejido"
                    description="Gestiona retenciones por cliente, producto y lote con una vista clara para oficina, almacén, tablet y móvil."
                    icon={Layers3}
                    actions={!isAlmacenUser ? (
                        <button
                            type="button"
                            onClick={() => formReservaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                            className="cjm-primary-button inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold sm:w-auto"
                        >
                            <PlusCircle className="h-4 w-4" aria-hidden="true" />
                            <TranslatedText>Nueva reserva</TranslatedText>
                        </button>
                    ) : null}
                /></LocalizedElement>
                {error && (
                    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                        {uiPt(error)}
                    </div>
                )}

                <div className="cjm-phase5-reservas-overview grid grid-cols-1 gap-4 md:grid-cols-4">
                    <div className="cjm-card reservas-kpi rounded-2xl p-4">
                        <p className="text-sm text-gray-500"><TranslatedText>Reservas totales</TranslatedText></p>
                        <p className="mt-1 text-2xl font-bold text-gray-900">{loading || listError ? "—" : resumen.total}</p>
                    </div>

                    <div className="cjm-card reservas-kpi reservas-kpi-success rounded-2xl p-4">
                        <p className="text-sm text-green-700"><TranslatedText>Activas</TranslatedText></p>
                        <p className="mt-1 text-2xl font-bold text-green-800">{loading || listError ? "—" : resumen.activas}</p>
                    </div>

                    <div className="cjm-card reservas-kpi reservas-kpi-warning rounded-2xl p-4">
                        <p className="text-sm text-amber-700"><TranslatedText>Vencidas</TranslatedText></p>
                        <p className="mt-1 text-2xl font-bold text-amber-800">{loading || listError ? "—" : resumen.vencidas}</p>
                    </div>

                    <div className="cjm-card reservas-kpi reservas-kpi-primary rounded-2xl p-4">
                        <p className="text-sm text-blue-700"><TranslatedText>Metros retenidos activos</TranslatedText></p>
                        <p className="mt-1 text-2xl font-bold text-blue-800">
                            {loading || listError ? "—" : `${resumen.metrosActivos.toFixed(2)} m`}
                        </p>
                    </div>
                </div>

                {isAlmacenUser && (
                    <div className="cjm-card reservas-section rounded-2xl p-4 md:p-6">
                        <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                            <div>
                                <h2 className="text-2xl font-black text-gray-900">
                                    <TranslatedText>Tejidos reservados</TranslatedText>
                                </h2>
                                <p className="text-sm text-gray-500">
                                    <TranslatedText>Vista rápida de almacén por producto, lote y metros reservados.</TranslatedText>
                                </p>
                            </div>

                            <div className="flex flex-col gap-2 md:flex-row md:items-center">
                                <LocalizedElement><input
                                    value={searchTerm}
                                    onChange={(event) => setSearchTerm(event.target.value)}
                                    placeholder="Buscar producto, descripción, lote o reserva..."
                                    aria-label={translateCurrent('Buscar producto, descripción, lote o reserva...')}
                                    className="cjm-input min-h-11 rounded-xl px-3 py-2.5 text-base sm:text-sm"
                                /></LocalizedElement>

                                <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                                    <input
                                        type="checkbox"
                                        checked={showOnlyActive}
                                        onChange={(event) => setShowOnlyActive(event.target.checked)}
                                    />
                                    <TranslatedText>Solo activas</TranslatedText>
                                </label>
                            </div>
                        </div>

                        {loading ? (
                            <QueryLoading message={uiPt("Cargando tejidos reservados...")} />
                        ) : listError ? (
                            <QueryError message={uiPt("No se pudieron cargar las reservas.")} onRetry={loadReservas} />
                        ) : tejidosReservados.length === 0 ? (
                            <EmptyState compact title={translateCurrent("No hay tejidos reservados para mostrar.")} />
                        ) : (
                            <div className="reservas-table-wrap reservas-warehouse-table-wrap overflow-x-auto rounded-2xl border">
                                <table className="reservas-data-table min-w-full text-sm">
                                    <thead className="bg-gray-100">
                                        <tr className="text-left text-xs font-black uppercase tracking-wide text-gray-600">
                                            <th scope="col" className="px-4 py-3"><TranslatedText>Producto</TranslatedText></th>
                                            <th scope="col" className="px-4 py-3"><TranslatedText>Descripción</TranslatedText></th>
                                            <th scope="col" className="px-4 py-3"><TranslatedText>Lote</TranslatedText></th>
                                            <th scope="col" className="px-4 py-3 text-right"><TranslatedText>Metros reservados</TranslatedText></th>
                                            <th scope="col" className="px-4 py-3"><TranslatedText>Vencimiento</TranslatedText></th>
                                            <th scope="col" className="px-4 py-3"><TranslatedText>Reserva</TranslatedText></th>
                                            <th scope="col" className="px-4 py-3"><TranslatedText>Estado</TranslatedText></th>
                                        </tr>
                                    </thead>

                                    <tbody className="divide-y divide-gray-100 bg-white">
                                        {tejidosReservados.map((item) => (
                                            <tr
                                                key={item.id}
                                                className={[
                                                    'hover:bg-gray-50',
                                                    item.activa ? '' : 'bg-red-50',
                                                ].join(' ')}
                                            >
                                                <td data-label="Producto" className="whitespace-nowrap px-4 py-4">
                                                    <span className="text-lg font-black text-gray-900">
                                                        {item.codprodu}
                                                    </span>
                                                </td>

                                                <td data-label="Descripción" className="min-w-[280px] px-4 py-4">
                                                    <span className="font-semibold text-gray-700">
                                                        {item.desprodu}
                                                    </span>
                                                </td>

                                                <td data-label="Lote" className="whitespace-nowrap px-4 py-4">
                                                    <span className="rounded-xl bg-gray-100 px-3 py-2 text-base font-black text-gray-900">
                                                        {item.lotereservado}
                                                    </span>
                                                </td>

                                                <td data-label="Metros" className="whitespace-nowrap px-4 py-4 text-right">
                                                    <span className="text-xl font-black text-blue-700">
                                                        {item.stockreservado.toFixed(2)} m
                                                    </span>
                                                </td>

                                                <td data-label="Vencimiento" className="whitespace-nowrap px-4 py-4 font-semibold text-gray-700">
                                                    {formatDate(item.fechavencimientoreserva)}
                                                </td>

                                                <td data-label="Reserva" className="whitespace-nowrap px-4 py-4 font-bold text-gray-900">
                                                    #{item.idreserva}
                                                </td>

                                                <td data-label="Estado" className="whitespace-nowrap px-4 py-4">
                                                    <span
                                                        className={[
                                                            'rounded-full px-3 py-1 text-xs font-bold',
                                                            item.activa
                                                                ? 'bg-green-100 text-green-700'
                                                                : 'bg-red-100 text-red-700',
                                                        ].join(' ')}
                                                    >
                                                        <TranslatedText>{item.activa ? 'Activa' : 'Vencida'}</TranslatedText>
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}

                {!isAlmacenUser && (
                    <div className="cjm-card reservas-view-switch cjm-phase5-reservas-view-switch flex flex-col gap-3 rounded-2xl p-3 md:flex-row md:items-center md:justify-between">
                        <div>
                            <p className="text-sm font-semibold text-gray-700"><TranslatedText>Vista de reservas</TranslatedText></p>
                            <p className="text-xs text-gray-500">
                                <TranslatedText>Cambia entre la gestión completa y una tabla rápida de productos reservados.</TranslatedText>
                            </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                onClick={() => setActiveView('gestion')}
                                aria-pressed={activeView === 'gestion'}
                                className={[
                                    'rounded-xl px-4 py-2 text-sm font-bold',
                                    activeView === 'gestion'
                                        ? 'bg-blue-600 text-white'
                                        : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50',
                                ].join(' ')}
                            >
                                <TranslatedText>Gestión</TranslatedText>
                            </button>

                            <button
                                type="button"
                                onClick={() => setActiveView('rapida')}
                                aria-pressed={activeView === 'rapida'}
                                className={[
                                    'rounded-xl px-4 py-2 text-sm font-bold',
                                    activeView === 'rapida'
                                        ? 'bg-blue-600 text-white'
                                        : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50',
                                ].join(' ')}
                            >
                                <TranslatedText>Vista rápida</TranslatedText>
                            </button>
                        </div>
                    </div>
                )}

                {!isAlmacenUser && activeView === 'gestion' && (
                    <form
                        ref={formReservaRef}
                        onSubmit={handleSubmit}
                        className="cjm-card reservas-section rounded-2xl p-4 md:p-6"
                        aria-busy={saving}
                    >
                        <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                            <div>
                                <h2 className="text-xl font-bold text-gray-900">
                                    <TranslatedText>{editingId ? `Editar reserva ${editingId}` : 'Nueva reserva'}</TranslatedText>
                                </h2>
                                <p className="text-sm text-gray-500">
                                    <TranslatedText>Selecciona cliente, producto y metros. Puedes elegir los lotes manualmente o usar la selección automática.</TranslatedText>
                                </p>
                            </div>

                            {editingId && (
                                <button
                                    type="button"
                                    onClick={resetForm}
                                    className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                                >
                                    <TranslatedText>Cancelar edición</TranslatedText>
                                </button>
                            )}
                        </div>

                        <div className="mb-5 rounded-2xl border border-gray-200 bg-gray-50 p-4">
                            <p className="text-sm font-semibold text-gray-700"><TranslatedText>Usuario que crea la reserva</TranslatedText></p>
                            <p className="mt-1 text-base font-bold text-gray-900">
                                {(editingId ? editingCreator : currentUserLabel) || ptLabel("Usuario autenticado")}
                            </p>
                            <p className="mt-1 text-xs text-gray-500">
                                <TranslatedText>Este campo se guarda automáticamente desde la sesión.</TranslatedText>
                            </p>
                        </div>

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                            <div className="md:col-span-2">
                                <span className="mb-1 block text-sm font-semibold text-gray-700">
                                    <TranslatedText>Cliente</TranslatedText>
                                </span>

                                <ClientSearchBar
                                    searchScope="reservas"
                                    searchTerm={clientSearchTerm}
                                    setSearchTerm={(value) => { setClientSearchTerm(value); setForm(prev => ({...prev, codcliente: '', razclien: ''})); }}
                                    suggestions={clientSuggestions}
                                    setSuggestions={setClientSuggestions}
                                    handleSuggestionClick={handleClientSuggestionClick}
                                    handleSearchEnter={handleClientSearchEnter}
                                />

                                {form.codcliente && (
                                    <div className="mt-2 rounded-xl bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800">
                                        <TranslatedText>Cliente seleccionado:</TranslatedText> {form.razclien || form.codcliente}
                                        {form.razclien && form.codcliente ? ` · Código: ${form.codcliente}` : ''}
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-[110px_1fr] gap-3">
                                <label className="block">
                                    <span className="text-sm font-semibold text-gray-700"><TranslatedText>Serie</TranslatedText></span>
                                    <input
                                        name="seriepedventa"
                                        value={form.seriepedventa}
                                        onChange={handleMainChange}
                                        className="cjm-input mt-1 min-h-11 rounded-xl px-3 py-2.5 text-base uppercase"
                                        placeholder="A"
                                        maxLength={20}
                                    />
                                </label>

                                <label className="block">
                                    <span className="text-sm font-semibold text-gray-700"><TranslatedText>Pedido venta</TranslatedText></span>
                                    <LocalizedElement><input
                                        name="npedventa"
                                        value={form.npedventa}
                                        onChange={handleMainChange}
                                        type="number"
                                        className="cjm-input mt-1 min-h-11 rounded-xl px-3 py-2.5 text-base"
                                        placeholder="Número"
                                    /></LocalizedElement>
                                </label>
                            </div>

                            <label className="block">
                                <span className="text-sm font-semibold text-gray-700"><TranslatedText>Fecha reserva</TranslatedText></span>
                                <input
                                    name="fechareserva"
                                    value={form.fechareserva}
                                    onChange={handleMainChange}
                                    type="date"
                                    className="cjm-input mt-1 min-h-11 rounded-xl px-3 py-2.5 text-base"
                                    required
                                />
                            </label>

                            <label className="block">
                                <span className="text-sm font-semibold text-gray-700"><TranslatedText>Fecha vencimiento</TranslatedText></span>
                                <input
                                    name="fechavencimientoreserva"
                                    value={form.fechavencimientoreserva}
                                    onChange={handleMainChange}
                                    type="date"
                                    min={getTodayInputDate()}
                                    max={getMaxReservaVencimientoDate()}
                                    className="cjm-input mt-1 min-h-11 rounded-xl px-3 py-2.5 text-base"
                                    required
                                />
                            </label>

                            <label className="block md:col-span-3">
                                <span className="text-sm font-semibold text-gray-700"><TranslatedText>Descripción</TranslatedText></span>
                                <LocalizedElement><textarea
                                    name="descripcion"
                                    value={form.descripcion}
                                    onChange={handleMainChange}
                                    rows={3}
                                    className="cjm-input mt-1 min-h-11 rounded-xl px-3 py-2.5 text-base"
                                    placeholder="Observaciones de la reserva"
                                /></LocalizedElement>
                            </label>
                        </div>

                        <div className="mt-6">
                            <div className="mb-3 flex items-center justify-between gap-3">
                                <h3 className="text-lg font-bold text-gray-900"><TranslatedText>Productos reservados</TranslatedText></h3>

                                <button
                                    type="button"
                                    onClick={addProductLine}
                                    className="rounded-xl bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-700"
                                >
                                    <TranslatedText>Añadir producto</TranslatedText>
                                </button>
                            </div>

                            <div className="space-y-4">
                                {form.productos.map((producto, index) => {
                                    const selectedTotal = getSelectedLotsTotal(producto.selectedLots);
                                    const requestedTotal = normalizeNumber(producto.metrosSolicitados);
                                    const missingMeters = Number((requestedTotal - selectedTotal).toFixed(2));
                                    const lotes = lotesByProductLine[index] || [];

                                    return (
                                        <div
                                            key={producto.rowKey}
                                            className="rounded-2xl border border-gray-200 bg-gray-50 p-4"
                                        >
                                            <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.5fr_180px_auto]">
                                                <div>
                                                    <span className="mb-1 block text-sm font-semibold text-gray-700">
                                                        <TranslatedText>Producto</TranslatedText>
                                                    </span>

                                                    <ProductSearchBar
                                                        searchTerm={productSearchTerms[index] || ''}
                                                        setSearchTerm={(value) =>
                                                            setProductSearchTerms((prev) => ({
                                                                ...prev,
                                                                [index]: value,
                                                            }))
                                                        }
                                                        suggestions={productSuggestions[index] || []}
                                                        setSuggestions={(items) =>
                                                            setProductSuggestions((prev) => ({
                                                                ...prev,
                                                                [index]: items,
                                                            }))
                                                        }
                                                        handleSearchInputChange={(event) =>
                                                            handleProductSearchInputChange(index, event)
                                                        }
                                                        handleSearchKeyPress={(event) =>
                                                            handleProductSearchKeyPress(index, event)
                                                        }
                                                        handleSuggestionClick={(selectedProduct) =>
                                                            handleProductSuggestionClick(index, selectedProduct)
                                                        }
                                                    />

                                                    {producto.codprodu && (
                                                        <div className="mt-2 rounded-xl bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800">
                                                            <TranslatedText>Producto seleccionado:</TranslatedText> {producto.codprodu}
                                                            {producto.desprodu ? ` · ${producto.desprodu}` : ''}
                                                        </div>
                                                    )}
                                                </div>

                                                <label className="block">
                                                    <span className="text-sm font-semibold text-gray-700">
                                                        <TranslatedText>Metros necesarios</TranslatedText>
                                                    </span>
                                                    <input
                                                        value={producto.metrosSolicitados}
                                                        onChange={(event) =>
                                                            handleMetrosSolicitadosChange(index, event.target.value)
                                                        }
                                                        type="number"
                                                        min="0.01"
                                                        step="0.01"
                                                        className="cjm-input mt-1 min-h-11 rounded-xl px-3 py-2.5 text-base"
                                                        required
                                                    />
                                                </label>

                                                <div className="flex items-end">
                                                    <button
                                                        type="button"
                                                        onClick={() => removeProductLine(index)}
                                                        className="w-full rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                                                    >
                                                        <TranslatedText>Quitar</TranslatedText>
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="mt-4 flex flex-wrap gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        loadLotesForProductLine({
                                                            index,
                                                            codprodu: producto.codprodu,
                                                        })
                                                    }
                                                    className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100"
                                                >
                                                    <TranslatedText>{loadingLotesLine === index ? 'Cargando lotes...' : 'Cargar lotes'}</TranslatedText>
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() => handleAutoAllocate(index)}
                                                    className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
                                                >
                                                    <TranslatedText>Seleccionar lote automáticamente</TranslatedText>
                                                </button>

                                                {lotes.length > 0 && (
                                                    <span className="inline-flex items-center rounded-xl bg-white px-3 py-2 text-sm font-semibold text-gray-600 ring-1 ring-gray-200">
                                                        {lotes.length} <TranslatedText>lote</TranslatedText>{lotes.length === 1 ? '' : 's'} <TranslatedText>disponible</TranslatedText>
                                                        {lotes.length === 1 ? '' : 's'}
                                                    </span>
                                                )}
                                            </div>

                                            {producto.selectedLots.length > 0 && (
                                                <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-4">
                                                    <div className="mb-3 flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                                                        <h4 className="font-bold text-gray-900"><TranslatedText>Lotes asignados</TranslatedText></h4>

                                                        <div className="text-sm font-semibold">
                                                            <span className="text-gray-600">
                                                                <TranslatedText>Solicitado:</TranslatedText> {requestedTotal.toFixed(2)} <TranslatedText>m · Asignado:</TranslatedText>{' '}
                                                                {selectedTotal.toFixed(2)} m
                                                            </span>

                                                            {missingMeters > 0 && (
                                                                <span className="ml-2 text-red-600">
                                                                    <TranslatedText>Faltan</TranslatedText> {missingMeters.toFixed(2)} m
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="overflow-x-auto">
                                                        <table className="reservas-data-table min-w-full text-sm">
                                                            <thead>
                                                                <tr className="border-b border-gray-200 text-left text-gray-500">
                                                                    <th scope="col" className="py-2 pr-4"><TranslatedText>Lote</TranslatedText></th>
                                                                    <th scope="col" className="py-2 pr-4"><TranslatedText>Disponible</TranslatedText></th>
                                                                    <th scope="col" className="py-2 pr-4"><TranslatedText>Total lote</TranslatedText></th>
                                                                    <th scope="col" className="py-2 pr-4"><TranslatedText>Metros a reservar</TranslatedText></th>
                                                                    <th scope="col" className="py-2 pr-4"></th>
                                                                </tr>
                                                            </thead>

                                                            <tbody>
                                                                {producto.selectedLots.map((lote, lotIndex) => (
                                                                    <tr
                                                                        key={`${lote.codlote}-${lotIndex}`}
                                                                        className="border-b border-gray-100"
                                                                    >
                                                                        <td className="py-2 pr-4 font-bold text-gray-900">
                                                                            {lote.codlote}
                                                                        </td>

                                                                        <td className="py-2 pr-4">
                                                                            {lote.stockdisponible === null ||
                                                                                lote.stockdisponible === undefined
                                                                                ? '—'
                                                                                : `${normalizeNumber(lote.stockdisponible).toFixed(2)} m`}
                                                                        </td>

                                                                        <td className="py-2 pr-4">
                                                                            {lote.stocktotal === null ||
                                                                                lote.stocktotal === undefined
                                                                                ? '—'
                                                                                : `${normalizeNumber(lote.stocktotal).toFixed(2)} m`}
                                                                        </td>

                                                                        <td className="py-2 pr-4">
                                                                            <input
                                                                                value={lote.stockreservado}
                                                                                onChange={(event) =>
                                                                                    handleManualLotMetersChange(
                                                                                        index,
                                                                                        lotIndex,
                                                                                        event.target.value
                                                                                    )
                                                                                }
                                                                                type="number"
                                                                                min="0.01"
                                                                                step="0.01"
                                                                                className="w-32 rounded-xl border border-gray-300 px-3 py-2"
                                                                            />
                                                                        </td>

                                                                        <td className="py-2 pr-4">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    handleRemoveSelectedLot(index, lotIndex)
                                                                                }
                                                                                className="rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                                                                            >
                                                                                <TranslatedText>Quitar lote</TranslatedText>
                                                                            </button>
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                </div>
                                            )}

                                            {lotes.length > 0 && (
                                                <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-4">
                                                    <div className="mb-3 flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                                                        <div>
                                                            <h4 className="font-bold text-gray-900"><TranslatedText>Lotes disponibles</TranslatedText></h4>
                                                            <p className="text-sm text-gray-500">
                                                                <TranslatedText>Puedes elegir manualmente el lote o usar la selección automática.</TranslatedText>
                                                            </p>
                                                        </div>

                                                        <p className="text-sm font-semibold text-gray-600">
                                                            {lotes.length} <TranslatedText>lote</TranslatedText>{lotes.length === 1 ? '' : 's'} <TranslatedText>disponible</TranslatedText>
                                                            {lotes.length === 1 ? '' : 's'}
                                                        </p>
                                                    </div>

                                                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
                                                        {lotes.map((lote) => {
                                                            const isSelected = producto.selectedLots.some(
                                                                (selectedLot) =>
                                                                    String(selectedLot.codlote).trim() ===
                                                                    String(lote.codlote).trim()
                                                            );

                                                            const stockDisponible = normalizeNumber(lote.stockdisponible);

                                                            return (
                                                                <div
                                                                    key={`${lote.codprodu}-${lote.codlote}`}
                                                                    className={[
                                                                        'rounded-xl border p-3',
                                                                        isSelected
                                                                            ? 'border-blue-300 bg-blue-50'
                                                                            : 'border-gray-200 bg-gray-50',
                                                                    ].join(' ')}
                                                                >
                                                                    <div className="flex items-start justify-between gap-3">
                                                                        <div>
                                                                            <p className="font-bold text-gray-900">
                                                                                {lote.codlote}
                                                                            </p>

                                                                            <p className="text-sm text-gray-600">
                                                                                <TranslatedText>Total:</TranslatedText> {normalizeNumber(lote.stocktotal).toFixed(2)} m
                                                                            </p>

                                                                            <p className="text-sm text-amber-700">
                                                                                <TranslatedText>Reservado:</TranslatedText> {normalizeNumber(lote.stockreservado).toFixed(2)} m
                                                                            </p>

                                                                            <p className="text-sm font-bold text-green-700">
                                                                                <TranslatedText>Disponible:</TranslatedText> {stockDisponible.toFixed(2)} m
                                                                            </p>
                                                                        </div>

                                                                        {isSelected && (
                                                                            <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-bold text-blue-700">
                                                                                <TranslatedText>Seleccionado</TranslatedText>
                                                                            </span>
                                                                        )}
                                                                    </div>

                                                                    <button
                                                                        type="button"
                                                                        disabled={isSelected || stockDisponible <= 0}
                                                                        onClick={() => handleSelectLotManually(index, lote)}
                                                                        className="mt-3 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
                                                                    >
                                                                        <TranslatedText>{isSelected ? 'Ya seleccionado' : 'Elegir este lote'}</TranslatedText>
                                                                    </button>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="reservas-form-actions mt-6 flex justify-end">
                            <button
                                type="submit"
                                disabled={saving}
                                className="cjm-primary-button min-h-11 w-full rounded-xl px-5 py-2.5 text-sm font-bold sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <TranslatedText>{saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear reserva'}</TranslatedText>
                            </button>
                        </div>
                    </form>
                )}

                {!isAlmacenUser && activeView === 'rapida' && (
                    <div className="cjm-card reservas-section rounded-2xl p-4 md:p-6">
                        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                            <div>
                                <h2 className="text-xl font-bold text-gray-900">
                                    <TranslatedText>Vista rápida de productos reservados</TranslatedText>
                                </h2>
                                <p className="text-sm text-gray-500">
                                    <TranslatedText>Tabla por producto, usuario, metros y lote reservado.</TranslatedText>
                                </p>
                            </div>

                            <div className="flex flex-col gap-2 md:flex-row md:items-center">
                                <LocalizedElement><input
                                    value={searchTerm}
                                    onChange={(event) => setSearchTerm(event.target.value)}
                                    placeholder="Buscar producto, usuario, lote o cliente..."
                                    aria-label={translateCurrent('Buscar producto, usuario, lote o cliente...')}
                                    className="cjm-input min-h-11 rounded-xl px-3 py-2.5 text-base sm:text-sm"
                                /></LocalizedElement>

                                <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                                    <input
                                        type="checkbox"
                                        checked={showOnlyActive}
                                        onChange={(event) => setShowOnlyActive(event.target.checked)}
                                    />
                                    <TranslatedText>Solo activas</TranslatedText>
                                </label>
                            </div>
                        </div>

                        {loading ? (
                            <QueryLoading message={uiPt("Cargando reservas...")} />
                        ) : listError ? (
                            <QueryError message={uiPt("No se pudieron cargar las reservas.")} onRetry={loadReservas} />
                        ) : reservasRapidas.length === 0 ? (
                            <EmptyState compact title={translateCurrent("No hay productos reservados para mostrar.")} />
                        ) : (
                            <>
                                <div className="space-y-3 md:hidden">
                                    {reservasRapidas.map((item) => (
                                        <article key={`mobile-${item.id}`} className="cjm-card rounded-2xl p-4">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="cjm-muted text-xs"><TranslatedText>Reserva #</TranslatedText>{item.idreserva}</p>
                                                    <p className="mt-1 text-lg font-bold app-text">{item.codprodu}</p>
                                                    <p className="cjm-muted mt-0.5 line-clamp-2 text-sm">{item.desprodu || ptLabel("Sin descripción")}</p>
                                                </div>
                                                <span
                                                    className={[
                                                        'shrink-0 rounded-full px-3 py-1 text-xs font-bold',
                                                        item.activa
                                                            ? 'bg-green-100 text-green-700'
                                                            : 'bg-red-100 text-red-700',
                                                    ].join(' ')}
                                                >
                                                    <TranslatedText>{item.activa ? 'Activa' : 'Vencida'}</TranslatedText>
                                                </span>
                                            </div>

                                            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                                                <div className="rounded-xl bg-gray-50 p-3">
                                                    <p className="cjm-muted text-xs"><TranslatedText>Lote</TranslatedText></p>
                                                    <p className="mt-1 font-bold app-text">{item.lotereservado}</p>
                                                </div>
                                                <div className="rounded-xl bg-gray-50 p-3 text-right">
                                                    <p className="cjm-muted text-xs"><TranslatedText>Metros</TranslatedText></p>
                                                    <p className="mt-1 font-bold text-blue-700">{item.stockreservado.toFixed(2)} m</p>
                                                </div>
                                                <div className="col-span-2 rounded-xl bg-gray-50 p-3">
                                                    <p className="cjm-muted text-xs"><TranslatedText>Cliente</TranslatedText></p>
                                                    <p className="mt-1 font-semibold app-text">{item.clienteLabel || '—'}</p>
                                                    <p className="cjm-muted mt-0.5 text-xs"><TranslatedText>Usuario:</TranslatedText> {item.usuario || '—'} <TranslatedText>· Vence:</TranslatedText> {formatDate(item.fechavencimientoreserva)}</p>
                                                </div>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const reserva = reservas.find(
                                                        (itemReserva) => Number(itemReserva.idreserva) === Number(item.idreserva)
                                                    );
                                                    if (reserva) handlePrintReserva(reserva);
                                                }}
                                                className="cjm-icon-button mt-3 min-h-11 w-full rounded-xl px-3 text-sm font-semibold"
                                            >
                                                <TranslatedText>Imprimir reserva</TranslatedText>
                                            </button>
                                        </article>
                                    ))}
                                </div>

                                <div className="hidden overflow-x-auto md:block">
                                    <table className="reservas-data-table min-w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-gray-200 text-left text-gray-500">
                                            <th scope="col" className="py-3 pr-4"><TranslatedText>Reserva</TranslatedText></th>
                                            <th scope="col" className="py-3 pr-4"><TranslatedText>Producto</TranslatedText></th>
                                            <th scope="col" className="py-3 pr-4"><TranslatedText>Descripción</TranslatedText></th>
                                            <th scope="col" className="py-3 pr-4"><TranslatedText>Usuario</TranslatedText></th>
                                            <th scope="col" className="py-3 pr-4"><TranslatedText>Cliente</TranslatedText></th>
                                            <th scope="col" className="py-3 pr-4"><TranslatedText>Lote</TranslatedText></th>
                                            <th scope="col" className="py-3 pr-4 text-right"><TranslatedText>Metros</TranslatedText></th>
                                            <th scope="col" className="py-3 pr-4"><TranslatedText>Vencimiento</TranslatedText></th>
                                            <th scope="col" className="py-3 pr-4"><TranslatedText>Estado</TranslatedText></th>
                                            <th scope="col" className="py-3 pr-4"><TranslatedText>Acciones</TranslatedText></th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {reservasRapidas.map((item) => (
                                            <tr key={item.id} className="border-b border-gray-100 hover:bg-gray-50">
                                                <td className="py-3 pr-4 font-semibold text-gray-900">
                                                    #{item.idreserva}
                                                </td>

                                                <td className="py-3 pr-4 font-semibold text-gray-900">
                                                    {item.codprodu}
                                                </td>

                                                <td className="max-w-sm py-3 pr-4 text-gray-700">
                                                    {item.desprodu}
                                                </td>

                                                <td className="py-3 pr-4 font-semibold text-gray-700">
                                                    {item.usuario}
                                                </td>

                                                <td className="py-3 pr-4 text-gray-700">
                                                    <span className="font-semibold">{item.clienteLabel}</span>
                                                    {item.razclien && item.codcliente && (
                                                        <span className="block text-xs text-gray-500">
                                                            <TranslatedText>Código:</TranslatedText> {item.codcliente}
                                                        </span>
                                                    )}
                                                </td>

                                                <td className="py-3 pr-4 font-semibold text-gray-900">
                                                    {item.lotereservado}
                                                </td>

                                                <td className="py-3 pr-4 text-right font-bold text-blue-700">
                                                    {item.stockreservado.toFixed(2)} m
                                                </td>

                                                <td className="py-3 pr-4 text-gray-700">
                                                    {formatDate(item.fechavencimientoreserva)}
                                                </td>

                                                <td className="py-3 pr-4">
                                                    <span
                                                        className={[
                                                            'rounded-full px-3 py-1 text-xs font-bold',
                                                            item.activa
                                                                ? 'bg-green-100 text-green-700'
                                                                : 'bg-red-100 text-red-700',
                                                        ].join(' ')}
                                                    >
                                                        <TranslatedText>{item.activa ? 'Activa' : 'Vencida'}</TranslatedText>
                                                    </span>
                                                </td>

                                                <td className="py-3 pr-4">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const reserva = reservas.find(
                                                                (itemReserva) =>
                                                                    Number(itemReserva.idreserva) === Number(item.idreserva)
                                                            );

                                                            if (reserva) {
                                                                handlePrintReserva(reserva);
                                                            }
                                                        }}
                                                        className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                                                    >
                                                        <TranslatedText>Imprimir</TranslatedText>
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {!isAlmacenUser && activeView === 'gestion' && (
                    <div className="cjm-card reservas-section rounded-2xl p-4 md:p-6">
                        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                            <div>
                                <h2 className="text-xl font-bold text-gray-900"><TranslatedText>Reservas</TranslatedText></h2>
                                <p className="text-sm text-gray-500">
                                    <TranslatedText>Vista rápida de reservas activas y vencidas por producto y lote.</TranslatedText>
                                </p>
                            </div>

                            <div className="flex flex-col gap-2 md:flex-row md:items-center">
                                <LocalizedElement><input
                                    value={searchTerm}
                                    onChange={(event) => setSearchTerm(event.target.value)}
                                    placeholder="Buscar cliente, producto, lote o pedido..."
                                    className="cjm-input min-h-11 rounded-xl px-3 py-2.5 text-base sm:text-sm"
                                /></LocalizedElement>

                                <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                                    <input
                                        type="checkbox"
                                        checked={showOnlyActive}
                                        onChange={(event) => setShowOnlyActive(event.target.checked)}
                                    />
                                    <TranslatedText>Solo activas</TranslatedText>
                                </label>
                            </div>
                        </div>

                        {loading ? (
                            <QueryLoading message={uiPt("Cargando reservas...")} />
                        ) : listError ? (
                            <QueryError message={uiPt("No se pudieron cargar las reservas.")} onRetry={loadReservas} />
                        ) : filteredReservas.length === 0 ? (
                            <EmptyState compact title={translateCurrent("No hay reservas para mostrar.")} />
                        ) : (
                            <div className="grid grid-cols-1 gap-4">
                                {filteredReservas.map((reserva) => {
                                    const activa = isReservaActiva(reserva);
                                    const productos = Array.isArray(reserva.productos) ? reserva.productos : [];
                                    const metrosReserva = productos.reduce(
                                        (total, producto) => total + normalizeNumber(producto.stockreservado),
                                        0
                                    );

                                    return (
                                        <article
                                            key={reserva.idreserva}
                                            className="rounded-2xl border border-gray-200 bg-gray-50 p-4"
                                        >
                                            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <h3 className="text-lg font-bold text-gray-900">
                                                            <TranslatedText>Reserva #</TranslatedText>{reserva.idreserva}
                                                        </h3>

                                                        <span
                                                            className={[
                                                                'rounded-full px-3 py-1 text-xs font-bold',
                                                                activa
                                                                    ? 'bg-green-100 text-green-700'
                                                                    : 'bg-red-100 text-red-700',
                                                            ].join(' ')}
                                                        >
                                                            {activa ? ptLabel("Activa") : ptLabel("Vencida")}
                                                        </span>
                                                    </div>

                                                    <p className="mt-1 text-sm text-gray-600">
                                                        <TranslatedText>Cliente:</TranslatedText>{' '}
                                                        <strong>
                                                            {getClienteLabel(reserva)}
                                                        </strong>
                                                        {reserva.razclien && reserva.codcliente && (
                                                            <span className="text-gray-500">
                                                                {' '}<TranslatedText>· Código:</TranslatedText> {reserva.codcliente}
                                                            </span>
                                                        )}
                                                        {' '}<TranslatedText>· Usuario:</TranslatedText> <strong>{reserva.usuario}</strong>
                                                    </p>

                                                    {reserva.descripcion && (
                                                        <p className="mt-2 text-sm text-gray-700">
                                                            {reserva.descripcion}
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="flex flex-wrap gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => handlePrintReserva(reserva)}
                                                        className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                                                    >
                                                        <TranslatedText>Imprimir</TranslatedText>
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => handleEdit(reserva)}
                                                        className="rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                                                    >
                                                        <TranslatedText>Editar</TranslatedText>
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(reserva.idreserva)}
                                                        className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                                                    >
                                                        <TranslatedText>Eliminar</TranslatedText>
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
                                                <div className="rounded-xl bg-white p-3">
                                                    <p className="text-xs text-gray-500"><TranslatedText>Fecha reserva</TranslatedText></p>
                                                    <p className="font-bold text-gray-900">
                                                        {formatDate(reserva.fechareserva)}
                                                    </p>
                                                </div>

                                                <div className="rounded-xl bg-white p-3">
                                                    <p className="text-xs text-gray-500"><TranslatedText>Vencimiento</TranslatedText></p>
                                                    <p className="font-bold text-gray-900">
                                                        {formatDate(reserva.fechavencimientoreserva)}
                                                    </p>
                                                </div>

                                                <div className="rounded-xl bg-white p-3">
                                                    <p className="text-xs text-gray-500"><TranslatedText>Pedido venta</TranslatedText></p>
                                                    <p className="font-bold text-gray-900">
                                                        {reserva.npedventa
                                                            ? `${reserva.seriepedventa ? `${reserva.seriepedventa}-` : ''}${reserva.npedventa}`
                                                            : '—'}
                                                    </p>
                                                </div>

                                                <div className="rounded-xl bg-white p-3">
                                                    <p className="text-xs text-gray-500"><TranslatedText>Metros retenidos</TranslatedText></p>
                                                    <p className="font-bold text-gray-900">
                                                        {metrosReserva.toFixed(2)} m
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="mt-4 overflow-x-auto">
                                                <table className="reservas-data-table min-w-full text-sm">
                                                    <thead>
                                                        <tr className="border-b border-gray-200 text-left text-gray-500">
                                                            <th scope="col" className="py-2 pr-4"><TranslatedText>Producto</TranslatedText></th>
                                                            <th scope="col" className="py-2 pr-4"><TranslatedText>Descripción</TranslatedText></th>
                                                            <th scope="col" className="py-2 pr-4"><TranslatedText>Lote</TranslatedText></th>
                                                            <th scope="col" className="py-2 pr-4"><TranslatedText>Metros</TranslatedText></th>
                                                        </tr>
                                                    </thead>

                                                    <tbody>
                                                        {productos.map((producto, index) => (
                                                            <tr
                                                                key={`${producto.codprodu}-${producto.lotereservado}-${index}`}
                                                                className="border-b border-gray-100"
                                                            >
                                                                <td className="py-2 pr-4 font-semibold text-gray-900">
                                                                    {producto.codprodu}
                                                                </td>

                                                                <td className="max-w-sm py-2 pr-4 text-gray-700">
                                                                    {producto.desprodu || '—'}
                                                                </td>

                                                                <td className="py-2 pr-4 font-semibold text-gray-700">
                                                                    {producto.lotereservado || '—'}
                                                                </td>

                                                                <td className="py-2 pr-4">
                                                                    {normalizeNumber(producto.stockreservado).toFixed(2)} m
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </PageShell>
        {reservationToDelete && (
            <LocalizedElement><ConfirmDialog
                title="Eliminar reserva"
                message={translateCurrent('Se eliminará la reserva {id} y sus productos asociados. Esta acción no se puede deshacer.', { id: reservationToDelete?.idreserva })}
                confirmLabel="Eliminar reserva"
                onConfirm={confirmDeleteReservation}
                onCancel={() => { if (!deleteReservationLock.current) setReservationToDelete(null); }}
                loading={deletingReservation}
                destructive
            /></LocalizedElement>
        )}
        </>
    );
}

export default ReservasTejido;