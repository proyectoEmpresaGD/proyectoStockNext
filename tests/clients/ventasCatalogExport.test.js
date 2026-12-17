import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { userCanAccessRoute } from '../../src/utils/roleAccessConfig.js';
import { requireRouteAccess } from '../../server/middlewares/requireRouteAccess.js';
import { rejectSalesClientWrites } from '../../server/middlewares/rejectSalesClientWrites.js';
import { canViewClientHInvoices } from '../../server/utils/clientInvoiceSeriesAccess.js';
import { loadClientCatalogData, buildClientCatalogWorkbook, CLIENT_CATALOG_BRANDS } from '../../server/services/clientCatalogExcel.js';

const XLSX = createRequire(new URL('../../server/package.json', import.meta.url))('xlsx-js-style');
const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const sales = { role: 'ventas', codrepre: 'REP01', codrepres: ['REP02'] };
const commercial = { role: 'comercial', codrepre: 'REP01' };
const response = () => ({
    statusCode: 200, body: null, headers: {},
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    setHeader(key, value) { this.headers[key] = value; },
    send(value) { this.body = value; return this; },
});
function run(middleware, user) {
    const res = response();
    let allowed = false;
    middleware({ user }, res, () => { allowed = true; });
    return { allowed, status: res.statusCode };
}
function portfolioWith(model) {
    const source = read('server/utils/clientPortfolioAccess.js').replace(/^import .*?;\s*$/gm, '').replace(/^export /gm, '');
    return new Function('ClienteModel', source + '\nreturn {normalizeUserClientAccess,resolveClientDirectoryAccess,ensureClientAccess};')(model);
}
function loadController(path, name, vars) {
    const file = read(path);
    const source = file.slice(file.indexOf('export class ' + name)).replace('export class ', 'class ');
    return new Function(...Object.keys(vars), source + '\nreturn new ' + name + '();')(...Object.values(vars));
}

test('Ventas accede por rol a Clientes pero no obtiene permisos de escritura ni de informes', () => {
    const guard = requireRouteAccess('/clients', 'comercial', 'administracion', 'decoandyou', 'ventas');
    assert.equal(userCanAccessRoute('ventas', '/clients'), true);
    assert.equal(run(guard, sales).allowed, true);
    assert.equal(run(guard, null).status, 401);
    assert.equal(run(guard, { role: 'almacen' }).status, 403);
    const denied = { ...sales, route_access: { '/clients': 'deny' } };
    assert.equal(run(guard, denied).status, 403);
    assert.equal(userCanAccessRoute('ventas', '/clients', denied.route_access), false);
    assert.equal(run(rejectSalesClientWrites, sales).status, 403);
    assert.equal(run(rejectSalesClientWrites, { role: 'admin' }).allowed, true);
    assert.equal(run(rejectSalesClientWrites, commercial).allowed, true);
    assert.equal(userCanAccessRoute('ventas', '/informes-comerciales'), false);
    assert.equal(userCanAccessRoute('ventas', '/mapas-facturacion'), false);
    const routes = read('server/routes/clients.js');
    for (const verb of ['post', 'patch', 'delete']) assert.match(routes, new RegExp('router\\.' + verb + '\\([^\\n]*rejectSalesClientWrites'));
    for (const path of ['clients','clientPurchases','pedventa','stock']) {
        assert.match(read('server/routes/' + path + '.js'), /requireRouteAccess\('\/clients', 'comercial', 'administracion', 'decoandyou', 'ventas'\)/);
    }
});

test('la cartera de Ventas solo se abre en consultas de Clientes y nunca la de un comercial', async () => {
    const model = { userCanAccessClient: async ({codrepres, codclien, targetCodclien}) =>
        codrepres === undefined && codclien === undefined || codrepres?.includes('REP01') && targetCodclien === 'OWN' };
    const p = portfolioWith(model);
    for (const cartera of ['propia','equipo',undefined]) {
        assert.deepEqual(p.resolveClientDirectoryAccess(sales, cartera, {clientConsultation: true}), {codclien:undefined,codrepres:undefined});
        assert.deepEqual(p.resolveClientDirectoryAccess({role:'ventas'}, cartera, {clientConsultation: true}), {codclien:undefined,codrepres:undefined});
    }
    assert.deepEqual(p.normalizeUserClientAccess(sales).codrepres, ['REP01','REP02']);
    assert.deepEqual(p.resolveClientDirectoryAccess(commercial,'propia',{clientConsultation:true}).codrepres, ['REP01']);
    assert.equal(await p.ensureClientAccess({user:sales},response(),'OTHER',{clientConsultation:true}),true);
    assert.equal(await p.ensureClientAccess({user:sales},response(),'OTHER'),false);
    assert.equal(await p.ensureClientAccess({user:commercial},response(),'OTHER',{clientConsultation:true}),false);
    assert.equal(await p.ensureClientAccess({user:{role:'ventas'}},response(),'OTHER',{clientConsultation:true}),true);
});

test('H/HH para Ventas se habilita solo en consulta de Clientes y mantiene denegaciones explícitas', () => {
    assert.equal(canViewClientHInvoices(sales, {clientConsultation:true}), true);
    assert.equal(canViewClientHInvoices(sales), false);
    assert.equal(canViewClientHInvoices({...sales,route_access:{'/clients/series-h-hh':'deny'}},{clientConsultation:true}),false);
    assert.equal(canViewClientHInvoices(commercial,{clientConsultation:true}),false);
    assert.equal(canViewClientHInvoices({role:'admin'},{clientConsultation:true}),true);
});

test('listado, ranking, búsqueda, provincia, ficha, historial y pedidos comparten la consulta global', async () => {
    const calls = [];
    const model = Object.fromEntries(['getAll','getCount','getClientsWithBilling','search','getByProvince','getById','getByCodclien','getBillingHistory'].map(name =>
        [name, async (...args) => { calls.push([name,...args]); return name === 'getCount' ? 0 : []; }]));
    model.userCanAccessClient = async args => { calls.push(['authorization',args]); return args.codrepres === undefined && args.codclien === undefined; };
    const p = portfolioWith(model);
    const pending = {getByClient:async args => {calls.push(['pending',args]);return {orders:[]};}};
    const controller = loadController('server/controllers/clients.js','ClienteController',{
        ClienteModel:model, ClientPendingOrdersModel:pending, ...p, canViewClientHInvoices,
    });
    const req = {user:sales, query:{cartera:'propia',codrepres:'REP99',canViewHInvoices:false},params:{codclien:'OTHER',codprovi:'28'}};
    for (const method of ['getAll','getClientsWithBilling','search','getByProvince','getById','getByCodclien','getBillingHistory','getPendingOrders']) {
        const res = response();
        await controller[method](req,res);
        assert.equal(res.statusCode,200,method);
    }
    for (const [name,args,options] of calls) {
        if (['getAll','getCount','getClientsWithBilling','search','getByProvince','authorization'].includes(name)) {
            assert.equal(args.codrepres,undefined,name);
            assert.equal(args.codclien,undefined,name);
        }
        if (['getAll','getClientsWithBilling'].includes(name)) assert.equal(args.canViewHInvoices,true,name);
        if (name==='getBillingHistory') assert.equal(options.canViewHInvoices,true);
        if (name==='pending') assert.equal(args.codclien,'OTHER');
    }
});

const fixture = () => {
    const queryLog = [];
    const model = {
        async filterByMarcaAndFilter({codmarca,filter}) {
            queryLog.push([codmarca,filter]);
            if (codmarca==='ARE' && filter==='LIBRO') return [
                {codprodu:'00001',desprodu:'LIBRO A',obsoleto:'N'},
                {codprodu:'ARE02',desprodu:'LIBRO B',obsoleto:'N'},
                {codprodu:'ARE03',desprodu:'LIBRO OBSOLETO',obsoleto:' s '},
                {codprodu:'',desprodu:'Inválido'}
            ];
            if (codmarca==='ARE' && filter==='PERCHA') return [{codprodu:'00001',desprodu:'LIBRO A',obsoleto:'N'}];
            if (codmarca==='HAR' && filter==='LIBRO') return [{codprodu:'HAR01',desprodu:'CARRE GAME',obsoleto:'N'}];
            if (codmarca==='CJM' && filter==='QUALITY') return [{codprodu:'CJM01',desprodu:'=HYPERLINK("https://example.test")',obsoleto:'N'}];
            return [];
        }
    };
    const purchased = {async getPurchasedCodes(code,args) {queryLog.push([code,args]);return ['00001','HAR01','ARE03','OUTSIDE'];}};
    const stock = {async getAll({codes}) {queryLog.push(['stock',codes]);return [{codprodu:'00001',stockactual:'12.75'},{codprodu:'ARE02',stockactual:'-2.50'}];}};
    return {model,purchased,stock,queryLog};
};

test('catálogo completo: 15 combinaciones, duplicados, obsoletos, CARRE GAME, stock y orden', async () => {
    const f=fixture();
    const brands=await loadClientCatalogData({codclien:'0009',canViewHInvoices:true,productModel:f.model,purchaseModel:f.purchased,stockModel:f.stock});
    assert.equal(brands.length,5);
    assert.equal(f.queryLog.filter(([code])=>CLIENT_CATALOG_BRANDS.some(b=>b.code===code)).length,15);
    assert.deepEqual(f.queryLog[0],['0009',{canViewHInvoices:true}]);
    assert.deepEqual(brands[0].rows.map(r=>[r.code,r.types,r.purchased,r.stock]),[
        ['00001',['LIBRO','PERCHA'],true,12.75],['ARE02',['LIBRO'],false,-2.5]
    ]);
    assert.deepEqual(brands[3].rows.map(r=>r.code),['HAR01']);
    assert.deepEqual(brands[1].rows,[]);
    const book=buildClientCatalogWorkbook(XLSX,{codclien:'0009',razclien:'CLIENTE PRUEBA'},brands);
    const bytes=XLSX.write(book,{type:'buffer',bookType:'xlsx'});
    const restored=XLSX.read(bytes,{type:'buffer',cellStyles:true,cellNF:true});
    assert.deepEqual(restored.SheetNames,['Resumen','Arena','Bassari','Flamenco','Harbour','CJM']);
    assert.equal(restored.Sheets.Resumen.B2.v,'0009');
    assert.equal(restored.Sheets.Resumen.B10.v,4);
    assert.equal(restored.Sheets.Resumen.C10.v,2);
    assert.equal(restored.Sheets.Resumen.D10.v,2);
    assert.equal(restored.Sheets.Resumen.E10.v,0.5);
    assert.equal(restored.Sheets.Arena.B4.t,'s');
    assert.equal(restored.Sheets.Arena.B4.v,'00001');
    assert.equal(restored.Sheets.Arena.D4.v,'Sí');
    assert.equal(restored.Sheets.Arena.D5.v,'No');
    assert.equal(restored.Sheets.Arena.E4.t,'n');
    assert.equal(restored.Sheets.Arena.E4.v,12.75);
    assert.equal(restored.Sheets.Arena.E5.v,-2.5);
    assert.equal(restored.Sheets.Arena['!autofilter'].ref,'A3:E5');
    assert.equal(restored.Sheets.CJM.C4.t,'s');
    assert.equal(restored.Sheets.CJM.C4.f,undefined);
    assert.equal(restored.Sheets.Bassari['!ref'],'A1:E3');
});

test('exportación sin paginar: divide stock en lotes de 1000 y conserva todas las referencias', async () => {
    const chunks=[];
    const brands=await loadClientCatalogData({
        codclien:'C',canViewHInvoices:false,
        productModel:{filterByMarcaAndFilter:async ({codmarca,filter})=>codmarca==='ARE'&&filter==='QUALITY'?Array.from({length:1105},(_,i)=>({codprodu:'ARE'+i,desprodu:'QUALITY '+i})):[]},
        purchaseModel:{getPurchasedCodes:async()=>[]},
        stockModel:{getAll:async ({codes})=>{chunks.push(codes.length);return [];}},
    });
    assert.equal(brands[0].rows.length,1105);
    assert.deepEqual(chunks,[1000,105]);
    assert.equal(brands[0].rows.every(r=>!r.purchased && r.stock===0),true);
});

test('exportación protege la ficha antes de consultar y devuelve XLSX real solo al usuario autorizado', async () => {
    const f=fixture();
    let clientReads=0;
    const middlewarePortfolio=portfolioWith({userCanAccessClient:async ({codrepres})=>codrepres===undefined});
    const controller=loadController('server/controllers/clientPurchases.js','ClientPurchasesController',{
        XLSX, ClienteModel:{getById:async ({codclien})=>{clientReads++;return codclien==='UNKNOWN'?null:{codclien,razclien:'PRUEBA'};}},
        ProductModel:f.model, ClientPurchasesModel:f.purchased, StockModel:f.stock,
        loadClientCatalogData,buildClientCatalogWorkbook,canViewClientHInvoices,ensureClientAccess:middlewarePortfolio.ensureClientAccess,
    });
    const request = {user:commercial,params:{codclien:'OTHER'},query:{canViewHInvoices:true,codrepre:'ANY'}};
    const denied=response();
    await controller.exportCatalog(request,denied);
    assert.equal(denied.statusCode,403);
    assert.equal(clientReads,0);
    assert.equal(f.queryLog.length,0);
    const notFound=response();
    await controller.exportCatalog({...request,user:sales,params:{codclien:'UNKNOWN'}},notFound);
    assert.equal(notFound.statusCode,404);
    assert.equal(f.queryLog.length,0);
    const accepted=response();
    await controller.exportCatalog({...request,user:sales},accepted);
    assert.equal(accepted.statusCode,200);
    assert.equal(accepted.headers['Cache-Control'],'no-store');
    assert.match(accepted.headers['Content-Type'],/spreadsheetml.sheet/);
    assert.equal(accepted.headers['Content-Disposition'],'attachment; filename="catalogo-OTHER.xlsx"');
    assert.equal(XLSX.read(accepted.body,{type:'buffer'}).SheetNames.length,6);
    assert.deepEqual(f.queryLog[0],['OTHER',{canViewHInvoices:true}]);
});

test('la interfaz descarga con token y sin filtros visuales, con estado de error y cancelación', () => {
    const route=read('server/routes/clientPurchases.js');
    assert.match(route,/router.get\('\/client\/:codclien\/catalog.xlsx', canAccessClients, controller.exportCatalog/);
    const page=read('src/components/clientes/modal/CatalogTab.jsx');
    assert.match(page,/onClick=\{exportCatalog\}/);
    assert.match(page,/encodeURIComponent\(codclien\)\}\/catalog.xlsx/);
    assert.match(page,/disabled=\{exporting \|\| !codclien \|\| !token\}/);
    assert.match(page,/exportRequest.current\?\.abort\(\)/);
    assert.match(page,/role="alert"/);
    assert.match(page,/URL.revokeObjectURL/);
});
