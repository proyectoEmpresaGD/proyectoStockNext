import { INVOICE_EXPORT_COLUMNS, billingWorkbookRows } from '../../shared/billingOperations.js';

const EN = ['Channel','Series','Invoice number','Date','Customer code','Company name','Trading name','Tax ID','Payment method','Sales representative','Zone','Route','Gross (€)','VAT (€)','Total (€)','Selected amount (€)','Corrective invoice','SII status'];
export async function createBillingWorkbook(rows, { language = 'es', xlsx } = {}) {
    const XLSX = xlsx || (await import('xlsx-js-style')).default;
    const headers = [...(language === 'en' ? EN : INVOICE_EXPORT_COLUMNS.map(([,label]) => label)), language === 'en' ? 'Financial year' : 'Ejercicio'];
    const values = billingWorkbookRows(rows).map((row, i) => {
        if (typeof row[16] === 'boolean') row[16] = row[16] ? (language === 'en' ? 'Yes' : 'Sí') : 'No';
        return [...row, rows[i].ejercicio == null ? null : String(rows[i].ejercicio)];
    });
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...values]);
    sheet['!cols'] = headers.map((label,i) => ({wch: i === 5 || i === 6 ? 36 : Math.max(14,label.length + 3)}));
    sheet['!autofilter'] = {ref: sheet['!ref']};
    for (let col = 0; col < headers.length; col++) {
        const cell = sheet[XLSX.utils.encode_cell({r:0,c:col})];
        cell.s = {font:{bold:true,color:{rgb:'FFFFFF'}},fill:{fgColor:{rgb:'243B53'}},alignment:{vertical:'center'}};
    }
    for (let row = 1; row <= rows.length; row++) {
        for (let col = 12; col <= 15; col++) {
            const cell = sheet[XLSX.utils.encode_cell({r:row,c:col})];
            if (cell?.t === 'n') cell.z = '#,##0.00;[Red]-#,##0.00';
        }
    }
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, language === 'en' ? 'Invoices' : 'Facturas');
    return XLSX.write(book, {type:'buffer',bookType:'xlsx',compression:true});
}
