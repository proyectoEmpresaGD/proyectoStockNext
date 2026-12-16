import './fixtures/noDatabase.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { billingComparisonYears } from '../../shared/billingComparisonYears.js';
const { AnalyticsModel } = await import('../../server/models/Postgres/analytics.js');

test('selector: solo ejercicios con facturas anteriores al período elegido, sin rellenar huecos', () => {
    assert.deepEqual(billingComparisonYears([2026, 2025, '2023', 2025, 2020, null], '2026-01-01'), [2025, 2023, 2020]);
    assert.deepEqual(billingComparisonYears([2023, 2024, 2025, 2026], '2027-01-01'), [2026, 2025, 2024, 2023]);
    assert.deepEqual(billingComparisonYears([2023, 2024, 2025, 2026], '2023-01-01'), []);
    assert.deepEqual(billingComparisonYears(null, '2026-01-01'), []);
    assert.deepEqual(billingComparisonYears([], '2026-01-01'), []);
});

test('metadatos: años reales, sin fechas activas, con permisos y caché separada', async () => {
    const key = Symbol.for('billing.test.query');
    const calls = [];
    globalThis[key] = async (sql, values) => {
        if (sql.includes('information_schema.columns')) return { rows: ['fecha','ejercicio','canal','codserfacventa','nfacventa','codclien','razentre','impbruto','impiva','imptotal','impbase','impportes'].map(column_name => ({ column_name })) };
        if (sql.includes('EXTRACT(YEAR')) {
            calls.push({sql, values});
            return { rows: (sql.includes('2026-11-12') ? [2025, 2023] : [2026, 2025, 2023]).map(value => ({value})) };
        }
        return { rows: [] };
    };
    try {
        const base = {from:'2026-12-01', to:'2026-12-15', skipClients:'1'};
        assert.deepEqual((await AnalyticsModel.getFilters({...base, restrictContract:true})).availableYears, [2025, 2023]);
        assert.deepEqual((await AnalyticsModel.getFilters({...base, restrictContract:false})).availableYears, [2026, 2025, 2023]);
        assert.equal(calls.length, 2);
        assert.match(calls[0].sql, /2026-11-12/);
        assert.doesNotMatch(calls[1].sql, /2026-11-12/);
        assert.doesNotMatch(calls[0].sql, /2026-12-01|2026-12-15/);
        assert.deepEqual((await AnalyticsModel.getFilters({...base, from:'2023-01-01', restrictContract:true})).availableYears, [2025, 2023]);
        assert.equal(calls.length, 2);
    } finally { delete globalThis[key]; }
});
