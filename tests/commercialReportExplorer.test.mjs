import test from 'node:test';
import assert from 'node:assert/strict';
import { exploreCommercialRows, commercialProvinceFilter } from '../src/utils/commercialReportExplorer.js';
const rows = [
  {articulo:'A-1',descripcion:'Lino azul',marca:'ARE',marcaNombre:'Arena',unidades:8,unidadesAnterior:2,unidadesVariacion:300},
  {articulo:'B-1',descripcion:'Algodón azul',marca:'BAS',marcaNombre:'Bassari',unidades:-5,unidadesAnterior:10,unidadesVariacion:-150},
  {articulo:'B-2',descripcion:'Algodón rojo',marca:'BAS',marcaNombre:'Bassari',unidades:9,unidadesAnterior:0,unidadesVariacion:null},
];
test('search ignores accents and supports multiple terms and brand selection',()=>{
  assert.deepEqual(exploreCommercialRows(rows,{query:'algodon AZUL',brand:'BAS'}),[rows[1]]);
  assert.deepEqual(exploreCommercialRows(rows,{query:'arena A-1'}),[rows[0]]);
  assert.deepEqual(exploreCommercialRows(rows,{query:'algodon',brand:'ARE'}),[]);
});
test('sort uses signed amounts and leaves unavailable comparisons last without mutating report',()=>{
  assert.deepEqual(exploreCommercialRows(rows,{products:true,order:'current'}),[rows[2],rows[0],rows[1]]);
  assert.deepEqual(exploreCommercialRows(rows,{products:true,order:'change'}),[rows[0],rows[1],rows[2]]);
  assert.deepEqual(exploreCommercialRows(rows),rows);
  assert.equal(rows[0].articulo,'A-1');
  const clients=[{cliente:'Z',actual:-1},{cliente:'A',actual:0},{cliente:'B',actual:null}];
  assert.deepEqual(exploreCommercialRows(clients,{order:'current'}),[clients[1],clients[0],clients[2]]);
  assert.deepEqual(exploreCommercialRows(clients,{order:'name'}),[clients[1],clients[2],clients[0]]);
});

test('territory and exact reference filters combine with trend without mutating report',()=>{
  const data = [{...rows[0],etiqueta:'Madrid'}, {...rows[1],etiqueta:'Barcelona'}, {...rows[0],articulo:'A-10',etiqueta:'Madrid'}];
  assert.deepEqual(exploreCommercialRows(data,{products:true,reference:'A-1',territory:'Madrid',trend:'up'}),[data[0]]);
  assert.deepEqual(exploreCommercialRows(data,{products:true,trend:'down'}),[data[1]]);
  assert.equal(exploreCommercialRows(data,{products:true,order:'decline'})[0],data[1]);
});
test('coverage counts distinct references with documents, not mixed quantities or prior-only rows',async()=>{
  const {productCoverage}=await import('../src/utils/commercialReportExplorer.js');
  const data=[{...rows[0],lineas:1},{...rows[0],lineas:2,etiqueta:'Madrid'},{...rows[1],lineas:1},{...rows[2],lineas:0}];
  assert.deepEqual(productCoverage(data),[{label:'Arena',value:1},{label:'Bassari',value:1}]);
});

test('country mode never sends a province; province and Spanish client modes retain it', () => {
  for (const country of ['', 'ES', 'FR']) assert.equal(commercialProvinceFilter('articulos_pais', country, '28'), '');
  assert.equal(commercialProvinceFilter('articulos_provincia', '', '28'), '28');
  assert.equal(commercialProvinceFilter('articulos_provincia', '', ''), '');
  assert.equal(commercialProvinceFilter('provincias', '', '28'), '28');
  assert.equal(commercialProvinceFilter('articulos_cliente', 'ES', '28'), '28');
  assert.equal(commercialProvinceFilter('articulos_cliente', '', '28'), '28');
  assert.equal(commercialProvinceFilter('articulos_cliente', 'FR', '28'), '');
});
