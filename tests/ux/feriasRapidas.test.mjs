import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const page=read('src/pages/FeriasPage.jsx');
const service=read('server/services/feriasService.js');
const clients=read('server/models/Postgres/clients.js');
const submit=page.split('const submit=async()=>{')[1].split('return <div')[0];
const store=service.split('async function storeSubmission')[1].split('async function dispatch')[0];
test('la solicitud no requiere comprobar inventario ni llama al lector de stock',()=>{
 assert.doesNotMatch(submit,/availability\?\.canSubmit|window\.confirm|\/disponibilidad/);
 assert.doesNotMatch(store,/inventory\(|assertAvailability\(|stockReader\(|FERIA_STOCK/);
 assert.match(store,/validateFairProductLines\(data.lines, rows\)/);
 assert.match(store,/FROM productos/);
 const submitButtons=[...page.matchAll(/<button\b[^>]*onClick=\{submit\}[^>]*>/g)].map(m=>m[0]);
 assert.equal(submitButtons.length,3);
 for(const button of submitButtons)assert.doesNotMatch(button,/availability|checking/);
});
test('la consulta opcional ya no resta las solicitudes de feria',()=>{
 const inventory=service.split('async function inventory')[1].split('async function checkAvailability')[0];
 assert.doesNotMatch(inventory,/ferias_solicitudes/);
 assert.match(inventory,/summarizeFairInventory\(codes,rows,reservations.rows,\[\],products.rows\)/);
});
test('selector de registro contiene tres ferias fijas y otra opción; conserva selección y texto',()=>{
 assert.match(page,/const habitualFairs=\['Paris Déco Off','Intergift','Hábitat'\];/);
 assert.match(page,/habitualFairs\.map/);
 assert.doesNotMatch(page,/submissionFairs|VITE_FERIAS_HABITUALES/);
 assert.doesNotMatch(submit,/setFairSelection/);
 assert.match(page,/setFairChoices\(fairs.fairs/);
 assert.match(page,/setFair\(value==='__other__'\?'':value\)/);
 assert.match(page,/<select id="fair"/);
 assert.match(page,/Otra feria…/);
 assert.match(page,/fairSelection==='__other__'/);
 assert.doesNotMatch(page.split('const reset=')[1].split('const chooseExisting=')[0],/setFair\(/);
});
test('búsqueda de cliente evita agregaciones y mantiene filtros de cartera y clientes activos',()=>{
 const search=clients.split('static async searchForFair')[1].split('static async getCount')[0];
 assert.match(search,/buildClientWhere\(\{ codrepres, codclien \}\)/);
 assert.match(search,/hasEmptyCodrepresFilter/);
 assert.match(search,/hasEmptyCodclienFilter/);
 assert.match(search,/unnest/);
 assert.doesNotMatch(search,/pedventa|visitas|total_billing/);
 assert.match(service,/clientModel.searchForFair\(\{ limit: 12, query: q, \.\.\.access \}\)/);
 assert.match(service,/userCanAccessClient/);
});
test('envíos mantienen control de idempotencia, destinatarios y modificaciones de contacto acotadas',()=>{
 assert.match(store,/WHERE request_key=\$1/);
 assert.match(store,/pg_advisory_xact_lock\(62103/);
 assert.match(store,/\['contact','email','phone','mobile'\]/);
 assert.match(store,/data.thankYou \? \[\['CLIENTE',client.email\]\]/);
 assert.match(store,/mailPolicy.destination\(intendedTo\)/);
 assert.match(submit,/submitLock.current=true/);
});
test('buscadores descartan respuestas obsoletas, artículos admiten colección y marca',()=>{
 assert.match(page,/loadSuggestions=\{loadFairClientSuggestions\}/);
 assert.match(read('src/components/clientes/SearchBarClients.jsx'),/if \(!controller.signal.aborted\)/);
 assert.match(page,/version===productSearchVersion.current/);
 assert.equal((page.match(/\),180\);/g)||[]).length,1);
 assert.match(page,/debounceMs=\{180\}/);
 const search=service.split('async function searchProducts')[1].split('async function inventory')[0];
 assert.match(search,/productModel\.search\(\{query:q,limit:200,includeCatalogFields:true,activeOnly:true\}\)/);
 assert.match(read('server/models/Postgres/productos.js'),/includeCatalogFields[\s\S]*p\.coleccion[\s\S]*p\.codmarca/);
});

 test('sin correo el envío interno sigue disponible y con correo válido el agradecimiento está activado por defecto',()=>{
 assert.match(page,/const sendThankYou=thankYou&&validClientEmail/);
 assert.match(page,/client,thankYou:sendThankYou/);
 assert.doesNotMatch(submit,/thankYou&&!client.email/);
 assert.match(page,/checked=\{sendThankYou\}/);
 });
