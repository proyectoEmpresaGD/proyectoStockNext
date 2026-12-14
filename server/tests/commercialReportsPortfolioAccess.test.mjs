import * as reportDocumentLanguage from '../services/reportDocumentLanguage.js';
import * as clientReportLanguage from '../services/clientReportLanguage.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as visuals from '../services/reportVisuals.js';
import * as pdf from '../services/commercialReportPdf.js';
import * as numbers from '../../shared/reportNumberFormat.js';
import * as variance from '../../shared/reportYearVariance.js';
import * as descriptions from '../../shared/reportChartDescriptions.js';
import * as series from '../utils/clientInvoiceSeriesAccess.js';
import * as accessMiddleware from '../middlewares/requireCommercialReportsAccess.js';
import { canDownloadAnalyticsReports } from '../middlewares/requireAnalyticsReportsAccess.js';
import { commercialReportAccess } from '../../src/utils/commercialReportAccess.js';
import { userCanAccessRoute } from '../../src/utils/roleAccessConfig.js';

// Real services, routes and portfolio resolver. Only DB, Express transport and
// binary encoders are substituted; no external connections or real invoices.
const context = vm.createContext({ console: { info() {}, warn() {}, error() {} }, performance, process: { env: {} }, Buffer });
async function load(relative, imports) {
  const source = readFileSync(new URL(relative, import.meta.url), 'utf8');
  const module = new vm.SourceTextModule(source, { context, identifier: relative });
  await module.link(name => {
    const exports = imports[name];
    assert.ok(exports, `Unexpected import: ${relative} -> ${name}`);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, val] of Object.entries(exports)) this.setExport(key, val);
    }, { context });
  });
  await module.evaluate();
  return module.namespace;
}
const common = {
  './clientReportLanguage.js': clientReportLanguage,
  './reportDocumentLanguage.js': reportDocumentLanguage,
  '../db/pool.js': { default: { query() { assert.fail('Default DB must not be used'); } } },
  '../../shared/reportNumberFormat.js': numbers,
  '../../shared/reportYearVariance.js': variance,
  '../../shared/reportChartDescriptions.js': descriptions,
  './reportVisuals.js': visuals,
  './commercialReportPdf.js': pdf,
  '../utils/clientInvoiceSeriesAccess.js': series,
};
const portfolio = await load('../utils/clientPortfolioAccess.js', { '../models/Postgres/clients.js': { ClienteModel: {} } });
const service = await load('../services/commercialReportsService.js', { ...common, '../utils/clientPortfolioAccess.js': portfolio });
const ports = await load('../services/portesFacturacion.js', common);
const geo = await load('../services/commercialGeoReportsService.js', { ...common, './commercialReportsService.js': service, './portesFacturacion.js': ports });
const deliveries = [];
const encoder = format => async report => {
  deliveries.push({ format, report });
  return { filename: `test.${format}`, buffer: Buffer.from('mock binary') };
};
const route = await load('../routes/commercialReports.js', {
  ...common,
  express: { Router: () => ({ routes: new Map(), use(fn) { this.guard = fn; }, get(path, fn) { this.routes.set(path, fn); } }) },
  '../middlewares/requireCommercialReportsAccess.js': accessMiddleware,
  './commercialReportPdf.js': { ...pdf, createCommercialPdf: encoder('pdf') },
  '../services/commercialReportPdf.js': { ...pdf, createCommercialPdf: encoder('pdf') },
  '../services/commercialReportsService.js': { ...service, createCommercialExcel: encoder('xlsx') },
  '../services/commercialGeoReportsService.js': { ...geo, createCommercialGeoExcel: encoder('xlsx') },
});
const dates = { from: '2026-01-01', to: '2026-12-01' };
const commercial = { role: 'comercial', codrepre: '07', codrepres: ['07', '09'], username: 'test-commercial' };
const types = ['analisis_clientes', 'paises', 'provincias', 'articulos_pais', 'articulos_provincia', 'articulos_cliente'];
const formats = ['/preview', '/excel', '/pdf'];
const endpoints = [...formats, '/representantes', '/ubicaciones', '/clientes/search'];
const schema = { facventa: ['fecha','codrepre','codserfacventa','nfacventa','codclien'], albventa_linea: ['codclien','codprodu','cantidad','codserfacventa','nfacventa'], productos: ['codprodu','codmarca','desprodu'] };
const queryFor = type => ({ ...dates, type, cliente: type === 'articulos_cliente' ? 'C001' : '', query: 'Cliente' });
function isMetadata(sql) { return sql.includes('information_schema.columns'); }
function makeDb() {
  const calls = [];
  return { calls, async query(sql, params = []) {
    calls.push({ sql, params: JSON.parse(JSON.stringify(params)) });
    if (isMetadata(sql)) {
      return { rows: sql.includes('SELECT table_name, column_name') ? Object.entries(schema).flatMap(([table_name, columns]) => columns.map(column_name => ({table_name,column_name}))) : [{column_name:'codrepre'}] };
    }
    return { rows: [] };
  } };
}
async function request(path, user, query = {}, db = makeDb()) {
  const router = route.createCommercialReportsRouter({ db });
  const response = { statusCode: 200, headers: {}, status(code) { this.statusCode = code; return this; }, setHeader(key, value) { this.headers[key] = value; }, json(value) { this.body = value; return this; }, send(value) { this.body = value; return this; } };
  const req = { user, path, query };
  await router.guard(req, response, error => { if (error) throw error; return router.routes.get(path)(req, response); });
  return { response, calls: db.calls };
}
function assertSalesRestricted(calls, codes) {
  const data = calls.filter(call => !isMetadata(call.sql));
  assert.ok(data.length, 'Expected report SQL');
  for (const {sql, params} of data) {
    assert.match(sql, /BTRIM\((?:f|fv)\.codrepre::text\) = ANY\(\$\d+::text\[\]\)/);
    assert.ok(params.some(p => Array.isArray(p) && JSON.stringify(p) === JSON.stringify(codes)), JSON.stringify(params));
    assert.ok(!params.some(p => Array.isArray(p) && p.includes('99')), 'Unauthorized rep');
    assert.match(sql, /2026-11-12/);
    assert.match(sql, /codserfacventa/);
  }
}

test('all six endpoints reject unauthenticated, unrelated roles, and missing/invalid portfolios before DB access', async () => {
  const denied = [undefined, {role:'comercial'}, {role:'comercial',codrepres:'[]'}, {role:'comercial',codrepres:{}}, {role:'comercial',codrepre:'NULL',codrepres:[null,{}]}, {role:'comercial',username:'DECOANDYOU',codrepre:'07'}, ...['decoandyou','ventas','contabilidad','administracion','almacen','rrhh','compras','custom'].map(role=>({role,codrepre:'07',route_access:{'/informes':'allow','/informes-comerciales':'allow'}}))];
  for (const path of endpoints) for (const user of denied) {
    const { response, calls } = await request(path, user, queryFor('analisis_clientes'));
    assert.equal(response.statusCode, user ? 403 : 401, `${path} ${user?.role}`);
    assert.equal(calls.length, 0);
    assert.equal(response.headers['Cache-Control'], 'private, no-store');
  }
});
for (const type of types) {
  test(`${type}: preview, Excel and PDF restrict own/team/individual and ignore supplied scope`, async () => {
    for (const path of formats) for (const [extra,codes] of [[{},['07','09']],[{cartera:'propia'},['07']],[{representante:'09'},['09']]]) {
      const {response,calls} = await request(path, commercial, { ...queryFor(type), ...extra, codrepres:['99'], codrepre:'99', role:'admin', canViewH:true, route_access:{'/clients/series-h-hh':'allow'} });
      assert.equal(response.statusCode,200,`${path}: ${JSON.stringify(response.body)}`);
      assertSalesRestricted(calls,codes);
      for (const {params,sql} of calls.filter(c=>!isMetadata(c.sql))) { assert.equal(params[4],false); if(type.startsWith('articulos_')) assert.ok(params.some(p=>JSON.stringify(p)==='["ARE","BAS","FLA","HAR","CJM"]')); }
      if (type.startsWith('articulos_')) assert.equal(calls.filter(c=>!isMetadata(c.sql)).length,2,'current and previous periods');
    }
  });
  test(`${type}: arbitrary representative and other team member in own-only mode rejected for all formats`, async () => {
    for (const path of formats) for (const extra of [{representante:'99'},{cartera:'propia',representante:'09'}]) {
      const prior = deliveries.length;
      const {response,calls} = await request(path, commercial, {...queryFor(type),...extra});
      assert.equal(response.statusCode,403);
      assert.equal(calls.filter(c=>!isMetadata(c.sql)).length,0);
      assert.equal(deliveries.length,prior);
    }
  });
}

test('territories and client search share the same authorization; geography selection works for commercial', async () => {
  for (const type of ['paises','provincias','articulos_pais','articulos_provincia','analisis_clientes']) for (const path of ['/ubicaciones','/clientes/search']) {
    const q = { ...queryFor(type), representante:'09' };
    const result = await request(path,commercial,q);
    assert.equal(result.response.statusCode,200,JSON.stringify(result.response.body));
    assertSalesRestricted(result.calls,['09']);
    const denied = await request(path,commercial,{...q,representante:'99'});
    assert.equal(denied.response.statusCode,403);
    assert.equal(denied.calls.filter(c=>!isMetadata(c.sql)).length,0);
  }
});

test('representative list ignores client-supplied rep and only queries names of authorized codes', async () => {
  const {response,calls} = await request('/representantes',{...commercial,codrepres:['09','X998']},{representante:'99',codrepres:['99']});
  assert.equal(response.statusCode,200);
  assert.deepEqual(Array.from(response.body.representatives,r=>r.codigo),['07','09','X998']);
  for (const {sql,params} of calls) { assert.match(sql,/BTRIM\(u\.codrepre::text\) = ANY\(\$1::text\[\]\)/); assert.ok(params[0].every(code=>['07','09','X998'].includes(code))); }
});

test('historical Lola exception and explicit H/HH permission continue to apply', async () => {
  const lola = {role:'comercial',codrepre:'012',codrepres:['047'],route_access:{'/clients/series-h-hh':'allow'}};
  for (const type of types) {
    const {response,calls} = await request('/preview',lola,queryFor(type));
    assert.equal(response.statusCode,200);
    for (const {sql,params} of calls.filter(c=>!isMetadata(c.sql))) {
      assert.match(sql,/IN \('015', '15'\)/);
      assert.match(sql,/NOT IN \('H','HH',''\)/);
      const countries=params.find(p=>Array.isArray(p)&&p.includes('US'));
      assert.ok(countries.includes('FR')); assert.ok(!countries.includes('ES'));
      assert.equal(params[4],true);
    }
    const subordinate=await request('/preview',lola,{...queryFor(type),representante:'047'});
    assert.equal(subordinate.response.statusCode,200);
    assert.ok(subordinate.calls.filter(c=>!isMetadata(c.sql)).every(c=>!c.sql.includes("IN ('015', '15')")));
  }
});

test('historical authorized invoice remains visible without exposing the current unrelated representative code', () => {
  const scope=service.resolveCommercialScope(commercial,{cartera:'equipo'});
  const row={codigo:'C1',cliente:'Historical',representante:'07',representante_actual:'99',en_cartera:false,actual:20,anterior:100,documentos_actual:1,documentos_anterior:1};
  const report=service.makeCommercialReport([row],{type:'analisis_clientes'},scope);
  assert.equal(report.rows[0].representante,'07');
  assert.equal(report.rows[0].representanteActual,'');
  assert.equal(report.rows[0].actual,20);
  assert.equal(service.makeCommercialReport([row],{type:'analisis_clientes'},{role:'admin'}).rows[0].representanteActual,'99');
});

test('admin remains unrestricted; accounting never follows commercial permission', async () => {
  const {response,calls} = await request('/preview',{role:'admin'},queryFor('analisis_clientes'));
  assert.equal(response.statusCode,200);
  const data=calls.filter(c=>!isMetadata(c.sql));
  assert.equal(data[0].params[4],true);
  assert.doesNotMatch(data[0].sql,/codrepre::text\) = ANY/);
  assert.equal(canDownloadAnalyticsReports(commercial),false);
  assert.equal(canDownloadAnalyticsReports({role:'admin'}),true);
  for(const path of ['/informes','/informes-comerciales']) assert.equal(userCanAccessRoute('comercial',path),true);
  assert.equal(userCanAccessRoute('comercial','/centro-informes',{'/centro-informes':'allow'}),false);
});

test('serialized portfolios are normalized identically in UI and service, preserving leading zeros', () => {
  for (const codrepres of [['09','09','',null],'{"09","09"}','["09","09"]']) {
    const user={...commercial,codrepres};
    assert.deepEqual(commercialReportAccess(user).teamCodes,['07','09']);
    assert.deepEqual(Array.from(service.resolveCommercialScope(user,{cartera:'equipo'}).codrepres),['07','09']);
  }
  for(const user of [{role:'comercial'},{role:'comercial',codrepres:'[]'},{role:'comercial',codrepres:{}},{role:'comercial',codrepre:'NULL'},{role:'comercial',username:'DECOANDYOU',codrepre:'07'},{role:'decoandyou',codrepre:'07'}]) assert.equal(commercialReportAccess(user).canCommercial,false);
});


test('accounting and direction types are not a back door through the commercial endpoint', async () => {
  for(const type of ['integral','registro','resumen_contable','iva_contable','cierre_contable','rectificativas','clientes','evolucion_clientes']) for(const path of formats) {
    const {response,calls}=await request(path,commercial,queryFor(type));
    assert.equal(response.statusCode,400);
    assert.equal(calls.filter(c=>!isMetadata(c.sql)).length,0);
  }
});

test('directly supplied client code intersects invoice scope, never replaces it', async () => {
  for(const path of formats) {
    const result=await request(path,commercial,{...queryFor('articulos_cliente'),cliente:'OUTSIDE',representante:'09'});
    assert.equal(result.response.statusCode,200);
    assertSalesRestricted(result.calls,['09']);
    for(const {sql,params} of result.calls.filter(c=>!isMetadata(c.sql))) {
      assert.match(sql,/BTRIM\(c\.codclien::text\) = \$\d+/);
      assert.ok(params.includes('OUTSIDE'));
    }
  }
});

test('English exports preserve SQL and authorization; unsupported language rejects explicitly', async () => {
  const query={...queryFor('analisis_clientes'),representante:'09'};
  const es=await request('/excel',commercial,query);
  const en=await request('/excel',commercial,{...query,language:'en'});
  assert.equal(es.response.statusCode,200);assert.equal(en.response.statusCode,200);
  assert.deepEqual(en.calls,es.calls);
  assert.equal(deliveries.at(-1).report.documentLanguage,'en');
  assertSalesRestricted(en.calls,['09']);
  const forbidden=await request('/excel',commercial,{...query,language:'en',representante:'99'});
  assert.equal(forbidden.response.statusCode,403);
  for(const [path,q] of [['/pdf',{...query,language:'fr'}],['/excel',{...query,language:'fr'}],['/excel',{...query,language:['es','en']}]]) {
    const result=await request(path,commercial,q);
    assert.equal(result.response.statusCode,400);assert.equal(result.response.body.code,'REPORT_LANGUAGE_UNAVAILABLE');assert.equal(result.calls.length,0);
  }
});

for (const type of types) for (const path of ['/excel','/pdf']) test(`${type} ${path}: language cannot change portfolio queries`, async()=>{
  const query = {...queryFor(type), representante:'09'};
  const es = await request(path,commercial,query);
  const en = await request(path,commercial,{...query,language:'en'});
  assert.equal(es.response.statusCode,200);assert.equal(en.response.statusCode,200);
  assert.deepEqual(en.calls,es.calls);
  assert.equal(deliveries.at(-1).report.documentLanguage,'en');
  assert.equal((await request(path,commercial,{...query,language:'en',representante:'99'})).response.statusCode,403);
});

test('province in both product modes constrains both years, exports and client search, without widening scope', async () => {
  for (const type of ['articulos_pais','articulos_cliente']) {
    const query = {...queryFor(type), provincia:'28', representante:'09'};
    for (const path of [...formats, '/clientes/search']) {
      const {response,calls} = await request(path, commercial, query);
      assert.equal(response.statusCode, 200, JSON.stringify(response.body));
      assertSalesRestricted(calls, ['09']);
      const data = calls.filter(c => !isMetadata(c.sql));
      assert.equal(data.length, path === '/clientes/search' ? 1 : 2);
      for (const {sql,params} of data) {
        assert.match(sql, /UPPER\(BTRIM\(COALESCE\(c\.codpais::text, ''\)\)\) = \$\d+/);
        assert.match(sql, /UPPER\(BTRIM\(COALESCE\(c\.codprovi::text, ''\)\)\) = \$\d+/);
        assert.ok(params.includes('ES') && params.includes('28'));
      }
      if (path === '/preview') assert.equal(response.body.filters.pais, 'ES');
      if (path === '/excel' || path === '/pdf') assert.equal(deliveries.at(-1).report.filters.provincia, '28');
      assert.equal((await request(path,commercial,{...query,pais:'FR'})).response.statusCode,400);
    }
    const locations = await request('/ubicaciones',commercial,query);
    assert.equal(locations.response.statusCode,200);
    assert.ok(Array.isArray(locations.response.body.countries));
    assert.ok(Array.isArray(locations.response.body.provinces));
    assertSalesRestricted(locations.calls,['09']);
    assert.ok(locations.calls.some(c=>c.sql.includes('c.codprovi') && c.params.includes('ES')));
  }
});

test('live detail opts into all main rows, retains totals, authorization and legacy preview cap', async () => {
  const db = makeDb();
  const original = db.query.bind(db);
  db.query = async (sql, params) => {
    const response = await original(sql,params);
    if (!sql.includes('facturas_enlazables AS')) return response;
    return {rows:Array.from({length:205},(_,i)=>({pais:'ES',articulo:`ARE${i}`,descripcion:`Artículo ${i}`,marca:'ARE',representante:'09',unidades:1,lineas:1,importe:0,incompletas:0,cabeceras_ambiguas:1,marcas_ambiguas:1}))};
  };
  const query = {...queryFor('articulos_pais'), provincia:'28', representante:'09'};
  const short = await request('/preview',commercial,query,db);
  const full = await request('/preview',commercial,{...query,detail:'1'},db);
  assert.equal(full.response.statusCode,200);
  assert.equal(short.response.body.rows.length,150);
  assert.equal(short.response.body.truncated,true);
  assert.equal(full.response.body.rows.length,205);
  assert.equal(short.response.body.representativeRows.length,150);
  assert.equal(full.response.body.representativeRows.length,205);
  assert.equal(full.response.body.totalRows,205);
  assert.equal(full.response.body.truncated,false);
  assert.deepEqual(full.response.body.summary,short.response.body.summary);
  assert.deepEqual(full.response.body.charts,short.response.body.charts);
  assertSalesRestricted(full.calls,['09']);
  assert.equal((await request('/preview',commercial,{...query,representante:'99',detail:'1'})).response.statusCode,403);
});
