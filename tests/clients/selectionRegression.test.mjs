import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildOrderHInvoiceExclusionSql } from '../../server/utils/clientInvoiceSeriesAccess.js';
const read = f => readFileSync(new URL('../../'+f, import.meta.url), 'utf8');
function clientModel() {
  const calls=[];
  const pool={async query(sql,params){ calls.push({sql,params}); return {rows:[{total:1}]}; }};
  const raw=read('server/models/Postgres/clients.js');
  const source=raw.slice(raw.indexOf('const buildNormalizedClientSearch =')).replace('export class ClienteModel','class ClienteModel');
  return { calls, Model:new Function('pool','CLIENT_FIELDS','buildOrderHInvoiceExclusionSql',`${source}\nreturn ClienteModel;`)(pool,[],buildOrderHInvoiceExclusionSql) };
}
test('cliente seleccionado: listado, contador y ranking restringen por código exacto sin sustituir la cartera', async()=>{
  const {Model,calls}=clientModel();
  const filter={codrepres:['REP01'],codclien:['0001','00010'],codpais:'ES',codprovi:'28',cliente:'0001',limit:10,offset:0};
  await Model.getAll(filter); await Model.getCount(filter); await Model.getClientsWithBilling(filter);
  for(const {sql,params} of calls){
    assert.match(sql,/BTRIM\(c\.codclien::text\) = \$5/);
    assert.match(sql,/codrepre = ANY/);
    assert.match(sql,/codclien = ANY/);
    assert.deepEqual(params.slice(0,5),[['0001','00010'],['REP01'],'ES','28','0001']);
  }
});
test('el autocompletado aplica país, provincia y permisos antes del límite',async()=>{
  const {Model,calls}=clientModel();
  await Model.search({query:'Madrid',limit:10,codrepres:['REP01'],codpais:'ES',codprovi:'28'});
  assert.deepEqual(calls[0].params,['%madrid%',['REP01'],'ES','28',10]);
  assert.match(calls[0].sql,/codpais = \$3[\s\S]*codprovi = \$4[\s\S]*LIMIT \$5/);
  assert.deepEqual(await Model.search({query:'Madrid',codrepres:[]}),[]);
  assert.equal(calls.length,1);
});
test('productos: búsqueda mixta por referencia y descripción, prioridad exacta y una imagen por producto',async()=>{
  const calls=[];
  const pool={async query(sql,params){calls.push({sql,params});return {rows:[{codprodu:'ARE02444'}]};}};
  const source=read('server/models/Postgres/productos.js').replace(/^import .*?;\s*$/gm,'').replace('export class ProductModel','class ProductModel');
  const Model=new Function('pool','loadProductFilterOptions',`${source}\nreturn ProductModel;`)(pool,()=>{});
  const rows=await Model.search({query:'ARE02444 VAN',limit:200});
  assert.equal(rows[0].codprodu,'ARE02444');
  assert.deepEqual(calls[0].params,['%ARE02444%','%VAN%','ARE02444 VAN',200,0]);
  assert.match(calls[0].sql,/codprodu::text ILIKE \$1/);
  assert.match(calls[0].sql,/codprodu::text ILIKE \$2/);
  assert.match(calls[0].sql,/LEFT JOIN LATERAL[\s\S]*?LIMIT 1[\s\S]*?ON TRUE/);
  assert.match(calls[0].sql,/UPPER\(BTRIM\(p\.codprodu::text\)\) = UPPER\(\$3\)/);
});
test('contrato UI: Stock delega Enter en un solo componente y elige por referencia exacta',()=>{
  const page=read('src/pages/paginaStock.jsx'); const bar=read('src/components/productos/SearchBar.jsx');
  assert.doesNotMatch(page,/addEventListener\(['"]keydown/);
  assert.match(page,/performSearch\(product\.codprodu, true\)/);
  assert.match(page,/debounceMs=\{0\}/);
  assert.match(page,/suggestAbortRef\.current\?\.abort\(\)/);
  assert.match(bar,/const selectSuggestion = \(selected\) => \{\s*debouncedUpdate\.cancel\(\)/);
});
test('contrato UI: selección exacta, territorio coherente y reintento de ubicaciones comerciales',()=>{
  const page=read('src/pages/paginaclients.jsx'); const report=read('src/pages/InformesComercialesPage.jsx');
  assert.match(page,/if \(selectedClientCode\) url \+= `&cliente=/);
  assert.match(page,/if \(country !== 'ES'\) setSelectedProvince\(null\)/);
  assert.match(page,/if \(option\) setSelectedCountry\('ES'\)/);
  assert.match(report,/if \(type !== 'paises' && selectedClient\) p\.set\('cliente', selectedClient\)/);
  assert.match(report,/trustServerMatches selectFirstOnEnter=/);
  assert.match(report,/setLocationRetry\(n=>n\+1\)/);
});
