/**
 * Exportación de la misma selección de Catálogo que utiliza la ficha del cliente.
 * Sin paginación ni filtros de pantalla: las cinco marcas y los tres tipos.
 * Los modelos se reciben como dependencias para poder probar sin conexión al ERP.
 */
export const CLIENT_CATALOG_BRANDS = Object.freeze([
    { code: 'ARE', name: 'Arena' },
    { code: 'BAS', name: 'Bassari' },
    { code: 'FLA', name: 'Flamenco' },
    { code: 'HAR', name: 'Harbour' },
    { code: 'CJM', name: 'CJM' },
]);
export const CLIENT_CATALOG_TYPES = Object.freeze(['LIBRO', 'PERCHA', 'QUALITY']);

const text = (value) => String(value ?? '').trim();
const compare = (a, b) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
const assertArray = (value, label) => {
    if (!Array.isArray(value)) throw new Error('Respuesta inválida: ' + label);
    return value;
};

export async function loadClientCatalogData({
    codclien, canViewHInvoices, productModel, purchaseModel, stockModel,
}) {
    const purchased = new Set(
        assertArray(await purchaseModel.getPurchasedCodes(codclien, { canViewHInvoices }), 'compras')
            .map(text).filter(Boolean)
    );
    const brands = [];
    // Tres consultas simultáneas como máximo. Reutiliza el filtro existente,
    // incluido CARRE GAME de Harbour y exclusiones ACC/tapilla.
    for (const brand of CLIENT_CATALOG_BRANDS) {
        const productsByType = await Promise.all(CLIENT_CATALOG_TYPES.map(filter =>
            productModel.filterByMarcaAndFilter({ codmarca: brand.code, filter })
        ));
        const byCode = new Map();
        for (const [index, products] of productsByType.entries()) {
            for (const product of assertArray(products, brand.code)) {
                const code = text(product.codprodu);
                if (!code || text(product.obsoleto).toUpperCase() === 'S') continue;
                if (!byCode.has(code)) byCode.set(code, {
                    code, description: text(product.desprodu), types: [],
                    purchased: purchased.has(code),
                });
                const row = byCode.get(code);
                const type = CLIENT_CATALOG_TYPES[index];
                if (!row.types.includes(type)) row.types.push(type);
            }
        }
        const rows = [...byCode.values()].sort((a, b) =>
            Number(b.purchased) - Number(a.purchased)
            || compare(a.types.join(' / '), b.types.join(' / '))
            || compare(a.description, b.description) || compare(a.code, b.code)
        );
        brands.push({ ...brand, rows });
    }

    // Mismo origen que el stock de la ficha. Las peticiones se limitan a
    // referencias de catálogo; nunca se descarga todo el inventario.
    const codes = [...new Set(brands.flatMap(brand => brand.rows.map(row => row.code)))];
    const stockByCode = new Map();
    for (let i = 0; i < codes.length; i += 1000) {
        const stock = await stockModel.getAll({ codes: codes.slice(i, i + 1000) });
        for (const row of assertArray(stock, 'stock')) {
            const amount = Number(row.stockactual);
            stockByCode.set(text(row.codprodu), Number.isFinite(amount) ? amount : 0);
        }
    }
    for (const brand of brands) {
        for (const row of brand.rows) row.stock = stockByCode.get(row.code) ?? 0;
    }
    return brands;
}

const palette = {
    dark: '243746', accent: 'E8EEF1', ink: '243746',
    green: '166534', greenBg: 'DCFCE7', red: '991B1B', redBg: 'FEE2E2',
};
const headerStyle = {
    font: { bold: true, color: { rgb: 'FFFFFF' } },
    fill: { patternType: 'solid', fgColor: { rgb: palette.dark } },
    alignment: { vertical: 'center' },
};

function makeSheet(XLSX, rows, { headerRow, widths, filter = false }) {
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols'] = widths.map(wch => ({ wch }));
    sheet['!rows'] = rows.map((_, i) => ({ hpt: i === 0 ? 24 : i === headerRow ? 23 : 17 }));
    for (let c = 0; c < widths.length; c++) {
        const cell = sheet[XLSX.utils.encode_cell({ r: headerRow, c })];
        if (cell) cell.s = headerStyle;
    }
    sheet.A1.s = { font: { bold: true, sz: 16, color: { rgb: palette.ink } } };
    sheet['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: widths.length - 1 } },
        { s: { r: 1, c: 2 }, e: { r: 1, c: widths.length - 1 } },
    ];
    // Filtro solo en tabla (no en los metadatos de cabecera).
    if (filter) sheet['!autofilter'] = {
        ref: XLSX.utils.encode_range({
            s: { r: headerRow, c: 0 },
            e: { r: rows.length - 1, c: widths.length - 1 },
        }),
    };
    return sheet;
}
const stats = rows => {
    const total = rows.length;
    const bought = rows.filter(row => row.purchased).length;
    return [total, bought, total - bought, total ? bought / total : 0];
};
const setPercentage = (XLSX, sheet, r, c) => {
    const cell = sheet[XLSX.utils.encode_cell({ r, c })];
    if (cell) cell.z = '0.0%';
};

export function buildClientCatalogWorkbook(XLSX, client, brands) {
    const book = XLSX.utils.book_new();
    const meta = ['Cliente', text(client.codclien), text(client.razclien)];
    const allRows = brands.flatMap(brand => brand.rows);
    const summaryRows = [
        ['Catálogo del cliente - Resumen'],
        meta,
        ['Artículos activos del catálogo: libros, perchas y qualities. Estado según compras visibles.'],
        ['Marca', 'Referencias', 'Compradas', 'No compradas', '% comprado'],
        ...brands.map(brand => [brand.name, ...stats(brand.rows)]),
        ['TOTAL', ...stats(allRows)],
    ];
    const summary = makeSheet(XLSX, summaryRows, { headerRow: 3, widths: [23, 18, 18, 21, 17] });
    summary['!merges'].push({ s: { r: 2, c: 0 }, e: { r: 2, c: 4 } });
    for (let r = 4; r < summaryRows.length; r++) setPercentage(XLSX, summary, r, 4);
    for (let c = 0; c < 5; c++) {
        summary[XLSX.utils.encode_cell({ r: summaryRows.length - 1, c })].s = {
            font: { bold: true, color: { rgb: palette.ink } },
            fill: { patternType: 'solid', fgColor: { rgb: palette.accent } },
        };
    }
    XLSX.utils.book_append_sheet(book, summary, 'Resumen');

    for (const brand of brands) {
        const rows = [
            [brand.name + ' - Catálogo'],
            meta,
            ['Tipo', 'Código', 'Descripción', 'Comprado', 'Stock disponible'],
            ...brand.rows.map(row => [
                row.types.join(' / '), row.code, row.description, row.purchased ? 'Sí' : 'No', row.stock,
            ]),
        ];
        const sheet = makeSheet(XLSX, rows, { headerRow: 2, widths: [27, 21, 64, 15, 20], filter: true });
        for (const [i, row] of brand.rows.entries()) {
            const r = i + 3;
            sheet[XLSX.utils.encode_cell({ r, c: 3 })].s = {
                font: { bold: true, color: { rgb: row.purchased ? palette.green : palette.red } },
                fill: { patternType: 'solid', fgColor: { rgb: row.purchased ? palette.greenBg : palette.redBg } },
            };
            const stockCell = sheet[XLSX.utils.encode_cell({ r, c: 4 })];
            stockCell.z = '0.00';
            if (row.stock < 10) stockCell.s = { font: { color: { rgb: palette.red } } };
        }
        XLSX.utils.book_append_sheet(book, sheet, brand.name);
    }
    return book;
}
