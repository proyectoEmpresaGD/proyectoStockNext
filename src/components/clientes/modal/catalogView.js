export const CATALOG_BRANDS = Object.freeze([
    { code: 'ARE', name: 'Arena', logo: 'logoArena (1).png' },
    { code: 'BAS', name: 'Bassari', logo: 'LOGO BASSARI negro.png' },
    { code: 'FLA', name: 'Flamenco', logo: 'logoFlamenco (1).png' },
    { code: 'HAR', name: 'Harbour', logo: 'logoHarbour (1).png' },
    { code: 'CJM', name: 'CJM', logo: 'CJM marca negro.png' },
]);

export const CATALOG_TYPES = Object.freeze([
    { code: 'LIBRO', label: 'Libros' },
    { code: 'PERCHA', label: 'Perchas' },
    { code: 'QUALITY', label: 'Quality' },
]);

export const CATALOG_PAGE_SIZE = 50;
const codeOf = (value) => String(value ?? '').trim();
const searchText = (value) => String(value ?? '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase();
const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** Same active selection as the existing client catalogue and XLSX. */
export function activeCatalogProducts(products) {
    const byCode = new Map();
    for (const product of products) {
        const code = codeOf(product?.codprodu);
        if (!code || String(product.obsoleto ?? '').trim().toUpperCase() === 'S' || byCode.has(code)) continue;
        byCode.set(code, { ...product, codprodu: code });
    }
    return [...byCode.values()];
}

export function buildCatalogRows(products, purchasedCodes, stockRows, purchasesReady, stockReady) {
    const purchased = new Set(purchasedCodes.filter(code => typeof code === 'string').map(codeOf).filter(Boolean));
    const stock = new Map(stockRows.filter(item => codeOf(item?.codprodu)).map(item => {
        const amount = Number(item.stockactual);
        return [codeOf(item.codprodu), Number.isFinite(amount) ? amount : 0];
    }));
    return products.map(product => ({
        ...product,
        purchaseState: !purchasesReady ? 'unknown' : purchased.has(codeOf(product.codprodu)) ? 'purchased' : 'missing',
        // A successful stock query without this reference keeps the previous zero
        // convention. A pending or failed request must not be presented as zero.
        stockValue: stockReady ? stock.get(codeOf(product.codprodu)) ?? 0 : null,
    }));
}

export function summarizeCatalog(rows, purchasesReady) {
    const total = rows.length;
    const purchased = purchasesReady ? rows.filter(row => row.purchaseState === 'purchased').length : null;
    const missing = purchased == null ? null : total - purchased;
    return { total, purchased, missing, coverage: purchased == null || !total ? null : Math.round(purchased / total * 100) };
}

export function filterCatalogRows(rows, { query = '', status = 'all', order = 'purchase' } = {}) {
    const needles = searchText(query).trim().split(/\s+/).filter(Boolean);
    const descriptionOrder = (a, b) => collator.compare(String(a.desprodu ?? ''), String(b.desprodu ?? '')) || collator.compare(a.codprodu, b.codprodu);
    const purchasePriority = row => row.purchaseState === 'purchased' ? 0 : row.purchaseState === 'missing' ? 1 : 2;
    return rows.filter(row => {
        if (status !== 'all' && row.purchaseState !== status) return false;
        const haystack = searchText(row.codprodu + ' ' + (row.desprodu ?? ''));
        return needles.every(needle => haystack.includes(needle));
    }).sort((a, b) => {
        if (order === 'reference') return collator.compare(a.codprodu, b.codprodu) || descriptionOrder(a, b);
        if (order === 'description') return descriptionOrder(a, b);
        if (order === 'stock') {
            if (a.stockValue == null || b.stockValue == null) {
                return Number(a.stockValue == null) - Number(b.stockValue == null) || descriptionOrder(a, b);
            }
            return b.stockValue - a.stockValue || descriptionOrder(a, b);
        }
        return purchasePriority(a) - purchasePriority(b) || descriptionOrder(a, b);
    });
}

export function catalogStockTone(value) {
    if (value == null) return 'unknown';
    return value <= 0 ? 'unavailable' : value < 10 ? 'low' : 'available';
}
