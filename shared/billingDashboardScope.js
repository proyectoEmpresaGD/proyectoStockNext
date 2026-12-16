export const DASHBOARD_BLOCKS = Object.freeze(['summary', 'series', 'timeseries', 'compliance', 'businessUnits', 'businessLines', 'dataQuality']);
const TAB_BLOCKS = Object.freeze({
    resumen: ['summary', 'series', 'timeseries', 'businessUnits', 'dataQuality'],
    comparacion: ['summary', 'series', 'timeseries'],
    lineas: ['businessLines'], unidades: ['businessUnits', 'series'], series: ['series'],
    tendencias: ['summary', 'timeseries'], clientes: ['summary'], calidad: ['dataQuality'],
    compliance: ['compliance'], facturas: [],
});
export function dashboardBlocksForTab(tab) {
    return [...(TAB_BLOCKS[tab] || DASHBOARD_BLOCKS)];
}
export function normalizeDashboardBlocks(value) {
    if (value == null || value === '') return [...DASHBOARD_BLOCKS];
    const requested = new Set((Array.isArray(value) ? value : [value]).flatMap(v => String(v).split(',')).map(v => v.trim()));
    const blocks = DASHBOARD_BLOCKS.filter(v => requested.has(v));
    if (!blocks.length) throw new Error('Bloques de facturación no válidos.');
    return blocks;
}
