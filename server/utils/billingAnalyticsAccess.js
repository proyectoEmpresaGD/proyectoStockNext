import { canViewClientHInvoices, CLIENT_H_INVOICE_CUTOFF_DATE } from './clientInvoiceSeriesAccess.js';

// Always overwrite the browser input. Internal model consumers retain their own policy.
export function billingAnalyticsFilters(query, user) {
    return { ...(query || {}), restrictContract: !canViewClientHInvoices(user) };
}

// Expressions are constructed from schema columns, never from request parameters.
export function billingContractVisibilitySql(restricted, serieExpr, dateExpr) {
    if (restricted !== true) return 'TRUE';
    if (serieExpr === 'NULL') return 'FALSE';
    const historical = dateExpr === 'NULL' ? 'FALSE' : `${dateExpr} < DATE '${CLIENT_H_INVOICE_CUTOFF_DATE}'`;
    return `((${serieExpr} IS NOT NULL AND ${serieExpr} NOT IN ('H','HH')) OR (${serieExpr} IN ('H','HH') AND ${historical}))`;
}
