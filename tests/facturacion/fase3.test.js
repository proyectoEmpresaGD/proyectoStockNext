import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BILLING_SECTIONS, billingSectionForTab, billingTabForSection } from '../../src/features/facturacion/billingNavigation.js';
import { dashboardBlocksForTab } from '../../shared/billingDashboardScope.js';
import { translate } from '../../src/i18n/translations.js';

const page = readFileSync(new URL('../../src/pages/FacturacionAnalyticsPage.jsx', import.meta.url), 'utf8');

test('cinco apartados mantienen las nueve vistas anteriores y recuperan Tendencias', () => {
    assert.equal(BILLING_SECTIONS.length, 5);
    const tabs = BILLING_SECTIONS.flatMap(section => section.leaves.map(leaf => leaf.key));
    assert.deepEqual([...tabs].sort(), ['resumen','comparacion','tendencias','lineas','unidades','series','clientes','facturas','calidad','compliance'].sort());
    assert.equal(new Set(tabs).size, tabs.length);
    for (const tab of tabs) assert.ok(page.includes(`tab === '${tab}'`), `Vista ${tab} no encontrada`);
});
test('enlaces directos desde el resumen activan el grupo y subapartado correcto', () => {
    for (const leaf of ['unidades','series','clientes','lineas']) assert.equal(billingSectionForTab(leaf).key, 'commercial');
    assert.equal(billingSectionForTab('facturas').key, 'invoices');
    assert.equal(billingSectionForTab('compliance').key, 'audit');
    assert.equal(billingSectionForTab('tendencias').key, 'evolution');
});
test('navegar entre grupos conserva una hoja válida y no modifica los filtros', () => {
    assert.equal(billingTabForSection('commercial','resumen'), 'lineas');
    assert.equal(billingTabForSection('commercial','clientes'), 'clientes');
    assert.equal(billingTabForSection('evolution','tendencias'), 'tendencias');
    assert.equal(billingTabForSection('audit','series'), 'calidad');
    assert.equal(billingTabForSection('invoices','calidad'), 'facturas');
    assert.equal(billingTabForSection('invalid','invalid'), 'resumen');
    assert.equal(billingSectionForTab('invalid').key, 'overview');
    assert.match(page, /<BillingNavigation tab=\{tab\} onChange=\{setTab\}/);
});
test('Tendencias solicita las series temporales y el resumen que utiliza el ranking, no control fiscal ni facturas', () => {
    assert.deepEqual(dashboardBlocksForTab('tendencias'), ['summary','timeseries']);
    assert.deepEqual(dashboardBlocksForTab('facturas'), []);
    assert.deepEqual(dashboardBlocksForTab('compliance'), ['compliance']);
});
test('etiquetas de grupos, subapartados y controles nuevos traducidas en inglés', () => {
    const labels = BILLING_SECTIONS.flatMap(s => [s.label,s.description,...s.leaves.map(l => l.label)]);
    for (const label of [...labels,'Filtros de facturación','Se aplican a todos los apartados','Series y ejercicios','Indicadores adicionales','Importe mostrado']) {
        if (label === 'Series') assert.equal(translate('en',label), 'Series');
        else assert.notEqual(translate('en',label), label, label);
        assert.equal(translate('es',label), label);
    }
    assert.equal(translate('en','Comparar con {year}',{year:2027}), 'Compare with 2027');
});
test('el buscador ya no está duplicado y la agrupación de tendencias tiene control propio', () => {
    assert.equal((page.match(/value=\{searchDraft\}/g) || []).length, 1);
    assert.equal((page.match(/value=\{filters.granularity\}/g) || []).length, 1);
    assert.match(page, /className="billing-metrics-disclosure cjm-card"/);
    assert.match(page, /onClick=\{clearAdvancedFilters\}/);
});
