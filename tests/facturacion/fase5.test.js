import './fixtures/noDatabase.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertInvoiceExportIntegrity } from '../../shared/billingOperations.js';
const { AnalyticsModel } = await import('../../server/models/Postgres/analytics.js');
import { BILLING_SECTIONS } from '../../src/features/facturacion/billingNavigation.js';
import { DASHBOARD_BLOCKS, dashboardBlocksForTab } from '../../shared/billingDashboardScope.js';
const read = p => readFileSync(new URL(`../../${p}`, import.meta.url),'utf8');
const querySymbol = Symbol.for('billing.test.query');
const invoice = {ejercicio:2026,canal:'01',serie:'E',nfacventa:'00001'};
const schema = ['fecha','ejercicio','canal','codserfacventa','nfacventa','codclien','razentre','impbruto','impiva','imptotal','impbase','impportes'];

test('exportación detecta páginas duplicadas aunque coincida el número total',()=>{
    assert.throws(()=>assertInvoiceExportIntegrity([invoice,{...invoice,serie:' e '}],2),/duplicadas/);
    assert.throws(()=>assertInvoiceExportIntegrity([invoice],2),/cantidad/);
    assert.doesNotThrow(()=>assertInvoiceExportIntegrity([invoice,{...invoice,ejercicio:2025},{...invoice,canal:'02'}],3));
    assert.doesNotThrow(()=>assertInvoiceExportIntegrity([{nfacventa:'001'},{nfacventa:'001'}],2));
    assert.doesNotThrow(()=>assertInvoiceExportIntegrity([],0));
});
test('cliente: exploración original sin texto y búsqueda incluso de un carácter; parámetros y permiso reales del modelo',async()=>{
    const calls=[];
    globalThis[querySymbol]=async(sql,values)=>{
        if(sql.includes('information_schema.columns')) return {rows:schema.map(column_name=>({column_name}))};
        calls.push({sql,values});
        return {rows:[{value:'0001',name:'Ejemplo'}]};
    };
    try {
        assert.deepEqual(await AnalyticsModel.searchBillingClients({restrictContract:true}),{items:[{value:'0001',label:'Ejemplo · 0001'}]});
        assert.deepEqual(calls[0].values,['',2000]);
        assert.match(calls[0].sql,/ORDER BY 1\s+LIMIT \$2/);
        assert.match(calls[0].sql,/2026-11-12/);
        await AnalyticsModel.searchBillingClients({q:'x',restrictContract:false});
        assert.deepEqual(calls[1].values,['x',30]);
        assert.doesNotMatch(calls[1].sql,/2026-11-12/);
        await AnalyticsModel.searchBillingClients({q:"'; SELECT 1;--",restrictContract:true});
        assert.deepEqual(calls[2].values,["'; select 1;--",30]);
        assert.doesNotMatch(calls[2].sql,/select 1;--/i);
    } finally { delete globalThis[querySymbol]; }
});
test('dashboard: selección real de métodos, permiso incluido en la caché y reutilización',async()=>{
    const originals = {}; const calls=[];
    const mapping = {summary:'getSummary',series:'getSeries',timeseries:'getTimeSeries',compliance:'getCompliance',businessUnits:'getBusinessUnits',businessLines:'getBusinessLines',dataQuality:'getDataQuality'};
    for (const [block,method] of Object.entries(mapping)) {
        originals[method]=AnalyticsModel[method];
        AnalyticsModel[method]=async filters=>{calls.push([block,filters.restrictContract]);return {scope:filters.restrictContract,block};};
    }
    const filters={from:'2026-04-02',to:'2026-04-05',blocks:'series,summary',restrictContract:true};
    try {
        const first=await AnalyticsModel.getDashboard(filters);
        assert.deepEqual(first.loadedBlocks,['summary','series']);
        assert.deepEqual(calls,[['summary',true],['series',true]]);
        await AnalyticsModel.getDashboard(filters);assert.equal(calls.length,2);
        const second=await AnalyticsModel.getDashboard({...filters,restrictContract:false});
        assert.equal(second.summary.scope,false);assert.equal(calls.length,4);
        const all=await AnalyticsModel.getDashboard({...filters,blocks:undefined});
        assert.deepEqual(all.loadedBlocks,[...DASHBOARD_BLOCKS]);
    } finally { Object.assign(AnalyticsModel,originals); }
});
test('las nueve vistas originales y Tendencias siguen accesibles y conservan sus ámbitos de carga',()=>{
    const leaves=BILLING_SECTIONS.flatMap(g=>g.leaves.map(l=>l.key));
    assert.equal(leaves.length,10);
    for(const key of ['resumen','comparacion','lineas','unidades','series','facturas','clientes','calidad','compliance','tendencias']) {
        assert.ok(leaves.includes(key));assert.ok(dashboardBlocksForTab(key).every(x=>DASHBOARD_BLOCKS.includes(x)));
    }
});
test('regresiones de interfaz: datos por cuenta, búsqueda sin resultados obsoletos, retorno y validación CSV',()=>{
    const page=read('src/pages/FacturacionAnalyticsPage.jsx');
    assert.match(page,/<PageErrorBoundary key=\{accountScope\}>/);
    assert.match(page,/user\?\.route_access/);
    assert.match(page,/options=\{clientSearchIsCurrent \? clientSearchResult.items : \[\]\}/);
    assert.match(page,/setCustomerReturn\(previous => previous \|\| \{ filters, tab \}\)/);
    assert.match(page,/assertInvoiceExportIntegrity\(rows, total\)/);
    const ops=read('src/features/facturacion/BillingOperations.jsx');
    assert.match(ops,/result.key === requestKey \? result/);
    assert.match(read('server/controllers/analyticsController.js'),/assertInvoiceExportIntegrity\(result.rows, result.rows.length\)/);
});

test('detalle de factura: no consulta líneas si la cabecera no está autorizada', async()=>{
    const calls=[];
    globalThis[querySymbol]=async(sql,values)=>{
        calls.push({sql,values});
        if(sql.includes('information_schema.columns')) return {rows:schema.map(column_name=>({column_name}))};
        if(sql.includes('FROM public.facventa')) return {rows:[]};
        throw new Error('No debe consultar documentos relacionados sin cabecera autorizada');
    };
    try {
        const result=await AnalyticsModel.getInvoiceLinks({from:'2026-01-01',to:'2026-12-15',restrictContract:true},{ejercicio:2026,canal:'01',serie:'H',numero:'00001'});
        assert.equal(result,null);
        assert.ok(calls.some(c=>c.sql.includes('2026-11-12') && c.values.slice(-4).join('|')==='2026|01|H|00001'));
        assert.ok(!calls.some(c=>c.sql.includes('FROM public.albventa_linea')));
    } finally {delete globalThis[querySymbol];}
});
test('detalle de factura: las líneas se consultan por ejercicio, canal, serie, número y cliente', async()=>{
    const calls=[];
    globalThis[querySymbol]=async(sql,values)=>{
        calls.push({sql,values});
        if(sql.includes('information_schema.columns')) return {rows:['ejercicio','canal','codserfacventa','nfacventa','codclien','codseralbventa','nalbventa','codserpedventa','npedventa'].map(column_name=>({column_name}))};
        if(sql.includes('FROM public.facventa')) return {rows:[{cliente:'00009'}]};
        if(sql.includes('FROM public.albventa_linea')) return {rows:[{ejercicio:2026,canal:'01',numero_albaran:'001',numero_pedido:'002'}]};
        throw new Error('SQL inesperado');
    };
    try {
        const result=await AnalyticsModel.getInvoiceLinks({from:'2026-01-01',to:'2026-12-15',restrictContract:true},{ejercicio:2026,canal:'01',serie:'E',numero:'00001'});
        assert.equal(result.available,true);assert.equal(result.rows.length,1);
        const links=calls.find(c=>c.sql.includes('FROM public.albventa_linea'));
        assert.deepEqual(links.values,[2026,'01','E','00001','00009']);
        for(const cond of ['ejercicio = $1','BTRIM(canal) = $2','UPPER(BTRIM(codserfacventa)) = $3','BTRIM(nfacventa) = $4','BTRIM(codclien) = $5']) assert.ok(links.sql.includes(cond));
    } finally {delete globalThis[querySymbol];}
});
test('ranking conserva las fechas comparables al cruzar año y los filtros/permisos de ambos periodos',async()=>{
    const original=AnalyticsModel.getClientSalesAggregates;
    const calls=[];
    AnalyticsModel.getClientSalesAggregates=async filters=>{calls.push(filters); return [{cliente:'001',neto: calls.length===1 ? '80':'100',facturas:1}];};
    try {
        const result=await AnalyticsModel.getClientRankingComparison({from:'2026-12-01',to:'2027-01-31',compareYear:2025,restrictContract:true,series:['E','EE'],amountMode:'total'});
        assert.deepEqual(result.previousRange,{from:'2025-12-01',to:'2026-01-31'});
        for(const call of calls){assert.equal(call.restrictContract,true);assert.equal(call.amountMode,'total');assert.deepEqual(call.series,['E','EE']);}
        assert.equal(result.rows[0].difference,-20);assert.equal(result.rows[0].variation,-20);
    } finally {AnalyticsModel.getClientSalesAggregates=original;}
});
