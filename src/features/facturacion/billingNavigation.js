// Navigation groups are UI-only: leaf IDs remain the existing request scopes.
const group = (key, label, description, leaves) => Object.freeze({ key, label, description, leaves: Object.freeze(leaves.map(([key, label]) => Object.freeze({ key, label }))) });
export const BILLING_SECTIONS = Object.freeze([
    group('overview', 'Resumen ejecutivo', 'Indicadores principales', [['resumen', 'Resumen']]),
    group('evolution', 'Evolución y comparativas', 'Periodos y ejercicios', [['comparacion', 'Comparación'], ['tendencias', 'Tendencias']]),
    group('commercial', 'Análisis comercial', 'Negocio, series y clientes', [['lineas', 'Líneas de negocio'], ['unidades', 'Tejido / Proyectos'], ['series', 'Series'], ['clientes', 'Clientes']]),
    group('invoices', 'Facturas', 'Consulta de documentos', [['facturas', 'Facturas']]),
    group('audit', 'Control y auditoría', 'Datos y cumplimiento', [['calidad', 'Calidad de datos'], ['compliance', 'Control fiscal']]),
]);
export const billingSectionForTab = (tab) => BILLING_SECTIONS.find(section => section.leaves.some(leaf => leaf.key === tab)) || BILLING_SECTIONS[0];
export function billingTabForSection(sectionKey, currentTab) {
    const section = BILLING_SECTIONS.find(item => item.key === sectionKey) || BILLING_SECTIONS[0];
    return section.leaves.some(leaf => leaf.key === currentTab) ? currentTab : section.leaves[0].key;
}
