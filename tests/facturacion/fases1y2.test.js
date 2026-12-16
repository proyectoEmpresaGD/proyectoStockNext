import test from 'node:test';
import assert from 'node:assert/strict';
import { DASHBOARD_BLOCKS, dashboardBlocksForTab, normalizeDashboardBlocks } from '../../shared/billingDashboardScope.js';
import { billingAnalyticsFilters, billingContractVisibilitySql } from '../../server/utils/billingAnalyticsAccess.js';
import * as backendSeries from '../../server/constants/facturacionSeries.js';
import * as frontendSeries from '../../src/Constants/facturacionSeries.js';
import { laborCalendarEntriesForYear, buildDateList, buildNonWorkingSetForYears, shiftRangeToYear } from '../../src/features/facturacion/laborCalendar.js';

test('dashboard sin blocks conserva los siete bloques del contrato anterior', () => {
    assert.deepEqual(normalizeDashboardBlocks(undefined), [...DASHBOARD_BLOCKS]);
    assert.deepEqual(normalizeDashboardBlocks(''), [...DASHBOARD_BLOCKS]);
});
test('carga por pestaña: no solicitar dashboard para facturas ni datos fiscales para resumen', () => {
    assert.deepEqual(dashboardBlocksForTab('facturas'), []);
    assert.deepEqual(dashboardBlocksForTab('resumen'), ['summary', 'series', 'timeseries', 'businessUnits', 'dataQuality']);
    assert.deepEqual(dashboardBlocksForTab('compliance'), ['compliance']);
    assert.deepEqual(dashboardBlocksForTab('calidad'), ['dataQuality']);
    assert.deepEqual(dashboardBlocksForTab('comparacion'), ['summary', 'series', 'timeseries']);
    assert.deepEqual(dashboardBlocksForTab('lineas'), ['businessLines']);
    assert.deepEqual(dashboardBlocksForTab('unidades'), ['businessUnits', 'series']);
    assert.deepEqual(dashboardBlocksForTab('series'), ['series']);
});
test('normalización de bloques ordenada, sin duplicados ni valores ajenos al catálogo', () => {
    assert.deepEqual(normalizeDashboardBlocks(['series,summary', 'summary', 'foo']), ['summary', 'series']);
    assert.throws(() => normalizeDashboardBlocks('foo'));
});
test('el servidor deriva la visibilidad de H/HH del usuario autenticado, no de la query', () => {
    assert.equal(billingAnalyticsFilters({ restrictContract: false }, { role: 'contabilidad' }).restrictContract, true);
    assert.equal(billingAnalyticsFilters({ restrictContract: true }, { role: 'admin' }).restrictContract, false);
    assert.equal(billingAnalyticsFilters({}, { role: 'contabilidad', route_access: { '/clients/series-h-hh': 'allow' } }).restrictContract, false);
    assert.equal(billingAnalyticsFilters({}, { role: 'administracion', route_access: { '/clients/series-h-hh': 'deny' } }).restrictContract, true);
    assert.equal(billingAnalyticsFilters({}, null).restrictContract, true);
});
test('la condición SQL conserva las H/HH anteriores al 12-11-2026 y falla de forma cerrada si no existe serie', () => {
    assert.equal(billingContractVisibilitySql(false, 'serie', 'fecha'), 'TRUE');
    assert.equal(billingContractVisibilitySql(true, 'NULL', 'fecha'), 'FALSE');
    const condition = billingContractVisibilitySql(true, 'serie', 'fecha');
    assert.match(condition, /NOT IN \('H','HH'\)/);
    assert.match(condition, /fecha < DATE '2026-11-12'/);
    assert.match(billingContractVisibilitySql(true, 'serie', 'NULL'), /AND FALSE/);
});
test('catálogo de frontend y servidor coincide para series conocidas y desconocidas', () => {
    assert.deepEqual(backendSeries.SALES_SERIES_CONFIG, frontendSeries.SALES_SERIES_CONFIG);
    for (const series of ['A','AA','AT','DV','TT','H',' hh ','I','V','ZZ','H2','']) {
        assert.equal(backendSeries.isCreditSerie(series), frontendSeries.isCreditSerie(series));
        assert.equal(backendSeries.isProjectSerie(series), frontendSeries.isProjectSerie(series));
        assert.equal(backendSeries.isInvoiceSerie(series), frontendSeries.isInvoiceSerie(series));
    }
    assert.equal(backendSeries.isCreditSerie('AT'), false);
    assert.equal(backendSeries.isCreditSerie('ZZ'), false);
    assert.equal(backendSeries.isCreditSerie('DV'), true);
    assert.equal(backendSeries.isCreditSerie('TT'), true);
    assert.equal(backendSeries.isProjectSerie('H2'), false);
});
test('festivos oficiales de Montilla para 2027 y días laborables', () => {
    const dates = laborCalendarEntriesForYear(2027).map(row => row.date);
    assert.deepEqual(dates, ['2027-01-01','2027-01-06','2027-03-01','2027-03-25','2027-03-26','2027-05-01','2027-07-14','2027-08-16','2027-09-06','2027-10-12','2027-11-01','2027-12-06','2027-12-08','2027-12-25']);
    assert.equal(buildDateList('2027-01-01', '2027-12-31', { excludeNonWorking: true, nonWorkingSet: buildNonWorkingSetForYears([2027]) }).length, 249);
});
test('comparar un rango que cruza diciembre-enero conserva el ejercicio siguiente', () => {
    assert.deepEqual(shiftRangeToYear('2027-12-01', '2028-01-31', 2026), { from:'2026-12-01', to:'2027-01-31' });
    assert.deepEqual(shiftRangeToYear('2028-02-29', '2028-02-29', 2027), { from:'2027-02-28', to:'2027-02-28' });
});
