import { getActiveLocale } from '../../i18n/locale.js';

const SEARCH_FETCH_LIMIT = 200;
const RESERVAS_NEW_REFRESH_INTERVAL_MS = 15000;

const emptyProductRequest = {
    codprodu: '',
    desprodu: '',
    metrosSolicitados: '',
    selectedLots: [],
};

const getTodayInputDate = (date = new Date()) => {
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const get = type => parts.find(part => part.type === type).value;
    return [get('year'),get('month'),get('day')].join('-');
};

const getMaxReservaVencimientoDate = () => {
    const date = new Date(getTodayInputDate() + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + 14);
    return date.toISOString().slice(0, 10);
};

const emptyReserva = {
    codcliente: '',
    razclien: '',
    descripcion: '',
    fechareserva: getTodayInputDate(),
    fechavencimientoreserva: '',
    seriepedventa: '',
    npedventa: '',
    productos: [{ ...emptyProductRequest }],
};

const getUserLabel = (user) => {
    return (
        user?.username ||
        user?.usuario ||
        user?.name ||
        user?.nombre ||
        user?.email ||
        user?.id ||
        ''
    );
};

const getUserRole = (user) => {
    return String(
        user?.role ||
        user?.rol ||
        user?.tipo ||
        user?.perfil ||
        ''
    )
        .trim()
        .toLowerCase();
};

const formatDate = (value) => {
    if (!value) return '—';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return String(value);

    return date.toLocaleDateString(getActiveLocale());
};

const toInputDate = (value) => {
    if (!value) return '';
    return String(value).slice(0, 10);
};

const isReservaActiva = (reserva) => {
    // A cached true from yesterday must not override today's expiry.
    if (reserva.activa === false) return false;
    const expiry = toInputDate(reserva.fechavencimientoreserva);
    return expiry ? expiry >= getTodayInputDate() : reserva.activa === true;
};

const normalizeNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
};

const escapeHtml = (value) => {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
};

const getClienteLabel = (reserva) => {
    return (
        reserva?.razclien ||
        reserva?.razcliente ||
        reserva?.nombrecliente ||
        reserva?.codcliente ||
        '—'
    );
};

const getSelectedLotsTotal = (selectedLots = []) => {
    return selectedLots.reduce(
        (total, lote) => total + normalizeNumber(lote.stockreservado),
        0
    );
};

const allocateLotsByQuantity = ({ lotes, metrosSolicitados }) => {
    const metros = normalizeNumber(metrosSolicitados);

    if (metros <= 0 || !Array.isArray(lotes) || lotes.length === 0) {
        return [];
    }

    const availableLotes = [...lotes]
        .map((lote) => ({
            codlote: lote.codlote,
            stockdisponible: normalizeNumber(lote.stockdisponible),
            stocktotal: normalizeNumber(lote.stocktotal),
            stockreservado: normalizeNumber(lote.stockreservado),
        }))
        .filter((lote) => lote.codlote && lote.stockdisponible > 0);

    const smallestEnoughLot = availableLotes
        .filter((lote) => lote.stockdisponible >= metros)
        .sort((a, b) => a.stockdisponible - b.stockdisponible)[0];

    if (smallestEnoughLot) {
        return [
            {
                codlote: smallestEnoughLot.codlote,
                stockreservado: Number(metros.toFixed(2)),
                stockdisponible: smallestEnoughLot.stockdisponible,
                stocktotal: smallestEnoughLot.stocktotal,
                stockreservadoPrevio: smallestEnoughLot.stockreservado,
            },
        ];
    }

    let remaining = metros;

    const sortedLotes = availableLotes.sort((a, b) => b.stockdisponible - a.stockdisponible);
    const selectedLots = [];

    for (const lote of sortedLotes) {
        if (remaining <= 0) break;

        const metrosDelLote = Math.min(lote.stockdisponible, remaining);

        selectedLots.push({
            codlote: lote.codlote,
            stockreservado: Number(metrosDelLote.toFixed(2)),
            stockdisponible: lote.stockdisponible,
            stocktotal: lote.stocktotal,
            stockreservadoPrevio: lote.stockreservado,
        });

        remaining = Number((remaining - metrosDelLote).toFixed(2));
    }

    return selectedLots;
};

const groupReservaProductsForEdit = (productos = []) => {
    const grouped = new Map();

    for (const producto of productos) {
        const codprodu = String(producto.codprodu || '').trim().toUpperCase();
        const lotereservado = String(producto.lotereservado || '').trim();
        const stockreservado = normalizeNumber(producto.stockreservado);

        if (!codprodu || !lotereservado || stockreservado <= 0) continue;

        if (!grouped.has(codprodu)) {
            grouped.set(codprodu, {
                codprodu,
                desprodu: producto.desprodu || '',
                metrosSolicitados: 0,
                selectedLots: [],
            });
        }

        const productGroup = grouped.get(codprodu);

        productGroup.metrosSolicitados = Number(
            (normalizeNumber(productGroup.metrosSolicitados) + stockreservado).toFixed(2)
        );

        productGroup.selectedLots.push({
            codlote: lotereservado,
            stockreservado,
            stockdisponible: null,
            stocktotal: null,
            stockreservadoPrevio: null,
        });
    }

    const result = Array.from(grouped.values());

    return result.length > 0 ? result : [{ ...emptyProductRequest }];
};


export {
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
};
