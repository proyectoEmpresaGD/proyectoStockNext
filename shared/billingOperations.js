export const MAX_INVOICE_EXPORT = 50000;

export const INVOICE_EXPORT_COLUMNS = Object.freeze([
    ['canal', 'Canal'], ['serie', 'Serie'], ['nfacventa', 'Número factura'],
    ['fecha', 'Fecha'], ['cliente', 'Código cliente'], ['razentre', 'Razón social'],
    ['nomcomer', 'Nombre comercial'], ['nifentre', 'NIF'], ['codforpago', 'Forma de pago'],
    ['codvend', 'Vendedor'], ['codzona', 'Zona'], ['codruta', 'Ruta'],
    ['impbruto', 'Bruto (€)'], ['impiva', 'IVA (€)'], ['imptotal', 'Total (€)'],
    ['importe_visualizado', 'Importe seleccionado (€)'],
    ['es_rectificativa', 'Rectificativa'], ['estadosii', 'Estado SII'],
]);

// Normalización de identidad completa: nunca aceptar un número sin su serie/canal/ejercicio.
export function parseInvoiceIdentity(input = {}) {
    const value = (key, max) => typeof input[key] === 'string' || typeof input[key] === 'number'
        ? String(input[key]).trim().slice(0, max + 1) : '';
    const year = value('ejercicio', 4), canal = value('canal', 40), serie = value('serie', 40).toUpperCase(), numero = value('numero', 80);
    if (!/^\d{4}$/.test(year) || !canal || canal.length > 40 || !serie || serie.length > 40 || !numero || numero.length > 80) return null;
    return { ejercicio: Number(year), canal, serie, numero };
}

export function assertInvoiceExportIntegrity(rows, expectedTotal) {
    if (!Array.isArray(rows) || rows.length !== expectedTotal) throw new Error('La cantidad de facturas ha cambiado durante la exportación. Reinténtalo para obtener un resultado completo.');
    const seen = new Set();
    for (const row of rows) {
        const identity = parseInvoiceIdentity({ ejercicio: row.ejercicio, canal: row.canal, serie: row.serie, numero: row.nfacventa });
        if (!identity) continue; // conservar documentos históricos con metadatos incompletos
        const key = JSON.stringify(identity);
        if (seen.has(key)) throw new Error('Se han detectado facturas duplicadas durante la exportación. Vuelve a intentarlo.');
        seen.add(key);
    }
}

export const BILLING_COLUMN_LABELS = Object.freeze(['Fecha','Serie','Tipo','Nº','Clase','Rectif.','Cliente','Razón social','NIF','Vendedor','Bruto','IVA','Total','Acción']);
export const REQUIRED_BILLING_COLUMNS = Object.freeze([1,3,13]);
export function normalizeHiddenColumns(input) {
    return Array.isArray(input) ? [...new Set(input.filter(i => Number.isInteger(i) && i >= 0 && i < BILLING_COLUMN_LABELS.length && !REQUIRED_BILLING_COLUMNS.includes(i)))] : [];
}

// Solo campos de filtros conocidos. Nunca persistir roles, permisos, tokens, filas ni búsquedas libres.
export function billingFavoriteSnapshot(filters = {}) {
    const result = {};
    for (const field of ['from','to','amountMin','amountMax','rectificativas','amountMode','granularity','compareMode','sort']) {
        if (typeof filters[field] === 'string' && filters[field].length <= 100) result[field] = filters[field];
    }
    for (const field of ['series','canal','cliente','compliance','vendedor','formaPago','zona','ruta','departamento','tipoFactura']) {
        if (Array.isArray(filters[field])) result[field] = filters[field].filter(x => typeof x === 'string' && x.length <= 100).slice(0,100);
    }
    if (filters.compareYear === null || Number.isInteger(filters.compareYear)) result.compareYear = filters.compareYear;
    if ([20,40,50,100,200].includes(filters.pageSize)) result.pageSize = filters.pageSize;
    return result;
}

export function mergeClientRankings(current, previous, compare) {
    const result = new Map();
    const add = (rows, prior) => {
        for (const row of rows) {
            const code = row.cliente == null ? null : String(row.cliente);
            const entry = result.get(code) || { cliente: code, razentre: row.razentre || '', current: 0, previous: compare ? 0 : null, facturas: 0, priorFacturas: compare ? 0 : null };
            const total = Number(row.neto);
            if (!Number.isFinite(total)) throw new Error('Importe de cliente no válido');
            if (prior) { entry.previous = total; entry.priorFacturas = Number(row.facturas); }
            else { entry.current = total; entry.facturas = Number(row.facturas); entry.razentre = row.razentre || entry.razentre; }
            result.set(code, entry);
        }
    };
    add(current, false);
    if (compare) add(previous, true);
    return [...result.values()].map(row => ({ ...row,
        difference: compare ? row.current - row.previous : null,
        variation: compare && row.previous > 0 ? (row.current - row.previous) / row.previous * 100 : null,
    })).sort((a,b) => b.current - a.current || String(a.cliente).localeCompare(String(b.cliente)));
}

const MONEY_FIELDS = new Set(['impbruto','impiva','imptotal','importe_visualizado']);
export function billingWorkbookRows(rows) {
    return rows.map(row => INVOICE_EXPORT_COLUMNS.map(([field]) => {
        const value = row[field];
        if (value === null || value === undefined || value === '') return null;
        if (field === 'es_rectificativa' && typeof value === 'boolean') return value;
        if (MONEY_FIELDS.has(field)) {
            const numeric = Number(value);
            if (!Number.isFinite(numeric)) throw new Error('Importe no válido para Excel');
            return numeric;
        }
        // Cell type string is explicit in the workbook. Preserve leading zeros and literal formula-like text.
        return String(value);
    }));
}
