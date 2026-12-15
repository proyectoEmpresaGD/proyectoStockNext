import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildOrderHInvoiceExclusionSql } from '../../server/utils/clientInvoiceSeriesAccess.js';
import { getDistinctCommercialName, matchesClientSearch } from '../../src/utils/clientSearch.js';
const read = f => readFileSync(new URL('../../'+f, import.meta.url), 'utf8');
function clientModel() {
  const calls=[];
  const pool={async query(sql,params){calls.push({sql,params});return {rows:[{total:1,codclien:'00001',razclien:'Empresa Ejemplo SL',nomcomer:'Décor & Casa'}]};}};
  const raw=read('server/models/Postgres/clients.js');
  const source=raw.slice(raw.indexOf('const buildNormalizedClientSearch =')).replace('export class ClienteModel','class ClienteModel');
  return {calls,Model:new Function('pool','CLIENT_FIELDS','buildOrderHInvoiceExclusionSql',`${source}\nreturn ClienteModel;`)(pool,[],buildOrderHInvoiceExclusionSql)};
}
test('nombre comercial en listado, recuento y ranking con idénticos filtros y parámetros', async()=>{
  const {Model,calls}=clientModel();
  const options={query:'DÉCOR & Casa',codrepres:['REP01'],codclien:['00001'],codpais:'ES',codprovi:'28',limit:10,offset:0};
  await Model.getAll(options); await Model.getCount(options); await Model.getClientsWithBilling(options);
  for(const {sql,params} of calls){
    assert.match(sql,/lower\(to_jsonb\(c\)->>'nomcomer'\)/);
    assert.match(sql,/OR[\s\S]*LIKE \$5/);
    assert.deepEqual(params.slice(0,5),[['00001'],['REP01'],'ES','28','%decorcasa%']);
    assert.match(sql,/codrepre = ANY/);
    assert.match(sql,/codclien = ANY/);
  }
});
test('autocompletado devuelve nombre comercial y mantiene búsqueda y permisos actuales', async()=>{
  const {Model,calls}=clientModel();
  const rows=await Model.search({query:'Décor',limit:10,codrepres:['REP01'],codpais:'ES',codprovi:'28'});
  assert.equal(rows[0].nomcomer,'Décor & Casa');
  assert.match(calls[0].sql,/lower\(to_jsonb\(clientes\)->>'nomcomer'\)/);
  assert.match(calls[0].sql,/lower\(razclien\)/);
  assert.match(calls[0].sql,/lower\(codclien::text\)/);
  assert.deepEqual(calls[0].params,['%decor%',['REP01'],'ES','28',10]);
  assert.deepEqual(await Model.search({query:'Décor',codrepres:[]}),[]);
  assert.equal(calls.length,1);
});
test('filtrado visual conserva coincidencias por nombre comercial, razón social y código',()=>{
  const client={codclien:'00001',razclien:'Empresa Ejemplo SL',nomcomer:'Décor & Casa'};
  for(const term of ['decor','DECOR CASA','decorcasa','casa','empresa','00001']) assert.equal(matchesClientSearch(client,term),true,term);
  assert.equal(matchesClientSearch(client,'no coincide'),false);
  assert.equal(matchesClientSearch({...client,nomcomer:null},'empresa'),true);
});
test('nombre comercial ausente o equivalente no duplica el nombre mostrado',()=>{
  assert.equal(getDistinctCommercialName({razclien:'Empresa SL',nomcomer:'  Décor & Casa  '}),'Décor & Casa');
  for(const nomcomer of [null,undefined,'','   ',' EMPRESA SL ']) assert.equal(getDistinctCommercialName({razclien:'Empresa SL',nomcomer}),'');
});
test('el selector de informes incorpora nombre comercial sin cambiar el código de selección',()=>{
  const service=read('server/services/commercialReportsService.js');
  assert.match(service,/OR regexp_replace\(translate\(lower\(COALESCE\(to_jsonb\(c\)->>'nomcomer', ''\)\)/);
  assert.match(service,/MAX\(NULLIF\(BTRIM\(to_jsonb\(c\)->>'nomcomer'\), ''\)\) AS nomcomer/);
  assert.match(read('src/pages/InformesComercialesPage.jsx'),/setSelectedClient\(String\(client.codclien\)\)/);
  assert.match(read('src/components/clientes/SearchBarClients.jsx'),/matchesClientSearch\(item, value\)/);
});
