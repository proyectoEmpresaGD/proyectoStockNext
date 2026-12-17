import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildOrderHInvoiceExclusionSql } from '../../server/utils/clientInvoiceSeriesAccess.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

function makeModel() {
    const calls = [];
    const pool = {
        async query(sql, params = []) {
            calls.push({ sql, params });
            if (/COUNT\(\*\)::int AS total/.test(sql)) return { rows: [{ total: 1 }] };
            return { rows: [{ codclien: '0001', total_billing: '75.50', ultimaVisita: null }] };
        },
    };
    const source = read('server/models/Postgres/clients.js')
        .slice(read('server/models/Postgres/clients.js').indexOf('const buildNormalizedClientSearch ='))
        .replace('export class ClienteModel', 'class ClienteModel');
    const Model = new Function('pool', 'CLIENT_FIELDS', 'buildOrderHInvoiceExclusionSql', `${source}\nreturn ClienteModel;`)(
        pool, [], buildOrderHInvoiceExclusionSql,
    );
    return { Model, calls };
}

test('listado, contador y ranking comparten todos los parámetros de cartera y geografía, e incluyen código', async () => {
    const { Model, calls } = makeModel();
    const filters = { codrepres: ['REP01'], codpais: 'ES', codprovi: '28', query: ' 00-01 ', limit: 10, offset: 20 };
    await Model.getAll(filters);
    await Model.getCount(filters);
    await Model.getClientsWithBilling(filters);
    assert.equal(calls.length, 3);
    assert.deepEqual(calls[0].params, [['REP01'], 'ES', '28', '%0001%', 10, 20]);
    assert.deepEqual(calls[1].params, [['REP01'], 'ES', '28', '%0001%']);
    assert.deepEqual(calls[2].params, calls[0].params);
    for (const { sql } of calls) {
        assert.match(sql, /codrepre = ANY/);
        assert.match(sql, /codclien::text/);
        assert.match(sql, /razclien/);
        assert.match(sql, /c\.codpais =/);
        assert.match(sql, /c\.codprovi =/);
    }
});

test('el importe del directorio se calcula en SQL sólo para los clientes paginados, sin solicitudes N+1', async () => {
    const { Model, calls } = makeModel();
    const rows = await Model.getAll({ offset: 0, limit: 10 });
    assert.equal(rows[0].total_billing, '75.50');
    assert.equal(calls.length, 1);
    assert.match(calls[0].sql, /WITH pagina AS MATERIALIZED/);
    assert.match(calls[0].sql, /importes_pagina AS MATERIALIZED/);
    assert.match(calls[0].sql, /p\.codclien IN \(SELECT c\.codclien FROM pagina c\)/);
    assert.match(calls[0].sql, /SUM\(GREATEST\(/);
    assert.match(calls[0].sql, /CASE WHEN COALESCE\(p\.dt1, 0\) > 0/);
    assert.match(calls[0].sql, /AS total_billing/);
    assert.match(calls[0].sql, /SELECT MAX\(v\.fecha\)/);
    assert.match(calls[0].sql, /v\.estado = 'completada'/);
    const browser = read('src/pages/paginaclients.jsx');
    assert.doesNotMatch(browser, /\/api\/pedventa\/client/);
    assert.match(browser, /Number\(client\.total_billing\)/);
});

test('listado y ranking aplican la misma exclusión H/HH salvo permiso explícito', async () => {
    const { Model, calls } = makeModel();
    await Model.getAll({ limit: 10, offset: 0 });
    await Model.getClientsWithBilling({ limit: 10, offset: 0 });
    await Model.getAll({ limit: 10, offset: 0, canViewHInvoices: true });
    await Model.getClientsWithBilling({ limit: 10, offset: 0, canViewHInvoices: true });
    for (const c of calls.slice(0, 2)) {
        assert.match(c.sql, /NOT EXISTS[\s\S]*av\.codserfacventa::text/);
        assert.match(c.sql, /2026-11-12/);
    }
    for (const c of calls.slice(2)) assert.doesNotMatch(c.sql, /albventa_linea|fv_historica/);
    assert.match(read('server/controllers/clients.js'), /ClienteModel\.getAll\(\{[^}]*canViewHInvoices: canViewClientHInvoices\(req\.user, \{ clientConsultation: true \}\)/);
});

test('carteras explícitamente vacías no consultan la base de datos', async () => {
    const { Model, calls } = makeModel();
    assert.deepEqual(await Model.getAll({ codrepres: [], limit: 10, offset: 0 }), []);
    assert.equal(await Model.getCount({ codrepres: [] }), 0);
    assert.deepEqual(await Model.getClientsWithBilling({ codclien: [], limit: 10, offset: 0 }), []);
    assert.equal(calls.length, 0);
});
