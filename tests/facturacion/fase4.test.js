import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_INVOICE_EXPORT, INVOICE_EXPORT_COLUMNS, parseInvoiceIdentity, normalizeHiddenColumns, BILLING_COLUMN_LABELS, billingFavoriteSnapshot, mergeClientRankings, billingWorkbookRows } from '../../shared/billingOperations.js';
import { exportRowsToCsv, INVOICE_EXPORT_COLUMNS as csvColumns } from '../../src/utils/facturacionMejoras.js';
import { createBillingWorkbook } from '../../server/services/billingWorkbook.js';
import { translate } from '../../src/i18n/translations.js';
const read = p => readFileSync(new URL(`../../${p}`, import.meta.url),'utf8');

test('la identidad requiere ejercicio, canal, serie y número y conserva ceros', () => {
    assert.deepEqual(parseInvoiceIdentity({ejercicio:'2026',canal:' 01 ',serie:' aa ',numero:'00051'}), {ejercicio:2026,canal:'01',serie:'AA',numero:'00051'});
    for (const bad of [{},{ejercicio:'2026',canal:'01',serie:'AA'},{ejercicio:'2026',canal:['01'],serie:'AA',numero:'1'},{ejercicio:'2026',canal:'01',serie:'AA',numero:'1'.repeat(81)}]) assert.equal(parseInvoiceIdentity(bad),null);
});
test('las 14 columnas permanecen visibles inicialmente y la clave y la acción no se pueden ocultar', () => {
    assert.equal(BILLING_COLUMN_LABELS.length,14);
    assert.deepEqual(normalizeHiddenColumns(undefined),[]);
    assert.deepEqual(normalizeHiddenColumns([0,1,2,2,3,13,14,-1,'4',12]),[0,2,12]);
});
test('favoritos excluyen búsqueda libre, filas, credenciales y permisos y copian los filtros', () => {
    const source={from:'2026-01-01',to:'2026-12-15',series:['E','EE'],cliente:['001'],search:'texto',token:'secret',restrictContract:false,rows:[{}],page:3,compareYear:2025,pageSize:40,amountMode:'total'};
    const saved=billingFavoriteSnapshot(source); source.series.push('H');
    assert.deepEqual(saved,{from:'2026-01-01',to:'2026-12-15',amountMode:'total',series:['E','EE'],cliente:['001'],compareYear:2025,pageSize:40});
});
test('ranking une clientes de ambos periodos, preserva abonos y no inventa porcentaje si base no positiva', () => {
    const current=[{cliente:'1',neto:'100',facturas:2,razentre:'A'},{cliente:'2',neto:'-10',facturas:1}];
    const previous=[{cliente:'1',neto:'50',facturas:1},{cliente:'3',neto:'70',facturas:3},{cliente:'2',neto:'-5',facturas:1}];
    const rows=mergeClientRankings(current,previous,true);
    assert.deepEqual(rows.map(x=>[x.cliente,x.current,x.previous,x.difference,x.variation]),[['1',100,50,50,100],['3',0,70,-70,-100],['2',-10,-5,-5,null]]);
    assert.equal(mergeClientRankings(current,[],false)[0].previous,null);
    assert.equal(mergeClientRankings(current,[],true)[0].variation,null);
});
test('CSV conserva exactamente sus columnas y protección frente a fórmulas', () => {
    assert.deepEqual(csvColumns,INVOICE_EXPORT_COLUMNS);
    assert.equal(csvColumns.length,18);
    assert.equal(MAX_INVOICE_EXPORT,50000);
    const csv=exportRowsToCsv([{cliente:'0001',razentre:'=1+1',impbruto:-12.5}],csvColumns);
    assert.match(csv,/0001/);assert.match(csv,/'=1\+1/);assert.match(csv,/-12,5/);
});
test('Excel mantiene códigos como texto y valores monetarios numéricos con signo original', () => {
    const row=billingWorkbookRows([{cliente:'0001',razentre:'=1+1',impbruto:'-10.50',impiva:'-2.21',imptotal:'-12.71',es_rectificativa:true}])[0];
    assert.equal(row[4],'0001');assert.equal(row[5],'=1+1');assert.equal(row[12],-10.5);assert.equal(row[14],-12.71);assert.equal(row[16],true);
    assert.throws(()=>billingWorkbookRows([{impbruto:'no válido'}]));
});
test('generador XLSX: contrato de hoja y celdas mediante adaptador simulado, sin afirmar escritura real', async () => {
    const encode_cell=({r,c})=>`${r}:${c}`;
    let sheet,book;
    const fake={utils:{encode_cell,aoa_to_sheet(values){sheet={'!ref':'A1:S2'};values.forEach((row,r)=>row.forEach((v,c)=>{if(v!=null)sheet[encode_cell({r,c})]={v,t:typeof v==='number'?'n':'s'};}));return sheet;},book_new(){return {};},book_append_sheet(b,s,name){book={name,s};}},write(){return Buffer.from('mock');}};
    const result=await createBillingWorkbook([{cliente:'0001',razentre:'=1+1',impbruto:'-10.5',es_rectificativa:true,ejercicio:2026}],{language:'en',xlsx:fake});
    assert.equal(result.toString(),'mock');assert.equal(book.name,'Invoices');assert.equal(sheet['0:18'].v,'Financial year');assert.equal(sheet['1:18'].v,'2026');assert.equal(sheet['1:4'].t,'s');assert.equal(sheet['1:5'].t,'s');assert.equal(sheet['1:12'].t,'n');assert.equal(sheet['1:16'].v,'Yes');assert.equal(sheet['!autofilter'].ref,'A1:S2');
});
test('rutas nuevas comparten autorización y exportación no confía en un límite del navegador', () => {
    const routes=read('server/routes/analytics.js'), ctrl=read('server/controllers/analyticsController.js'), model=read('server/models/Postgres/analytics.js');
    for(const route of ['invoices/export','invoices/links','client-ranking']) assert.ok(routes.includes(`router.get('/${route}', requireBillingAccess`));
    assert.match(ctrl,/getInvoices\(filters, \{ exportLimit: MAX_INVOICE_EXPORT \+ 1 \}\)/);
    assert.match(ctrl,/result\.rows\.length > MAX_INVOICE_EXPORT/);
    assert.match(model,/const pageSize = exportLimit === null \? safeFilters\.pageSize : exportLimit/);
    assert.match(model,/invoice\.rows\.length !== 1/);
    assert.match(model,/BTRIM\(codclien\) = \$5/);
    assert.match(model,/identity\.numero, invoice\.rows\[0\]\.cliente/);
});
test('controles anteriores permanecen: CSV, cancelación, buscador, detalle y ranking original', () => {
    const page=read('src/pages/FacturacionAnalyticsPage.jsx');
    for(const token of ['onClick={exportCsv}','onClick={cancelExport}','value={searchDraft}','onClick={() => setSelectedInvoice(r)}','title="Top clientes"','<BillingInvoiceDrawer','<BillingClientRanking','<BillingFavorites','<BillingColumns','onClick={exportExcel}']) assert.ok(page.includes(token),token);
    assert.match(page,/closest\('dialog\[open\]'\) \|\| document\.body/);
    for (let i=0;i<14;i++) assert.equal(page.split(`hidden={billingPreferences.hidden.includes(${i})}`).length-1,2);
});
test('traducciones de controles operativos nuevos en inglés',()=>{
    for(const label of ['Filtros favoritos','Personalizar columnas','Restaurar columnas','Cerrar detalle','Documentos relacionados','Ver facturas del cliente','Ranking ampliado de clientes','Exportar CSV','Exportar Excel','Preparando Excel','Volver a la consulta anterior']) assert.notEqual(translate('en',label),label,label);
});
