import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const page=read('src/pages/FeriasPage.jsx');
const css=read('src/styles/phase5c-modules.css');
test('captura conserva cámara, portapapeles, autorización y lectura de ambas caras',()=>{
 for(const fragment of ['capture="environment"','onPaste={e=>pasteCard(e,side)}','aria-describedby="fair-ocr-notice"','allowExternalOcr:true','!cardPhotos.some(Boolean)','{images}','reconcileCardReading(client,data.fields,previousAuto.current)','Foto preparada','Sin foto']) assert.ok(page.includes(fragment),fragment);
});
test('estados de trabajo distinguen preparación, lectura y envío',()=>{
 for(const label of ['Preparando imagen…','Leyendo tarjeta…','Guardando y enviando…']) assert.ok(page.includes(`setWorkLabel('${label}')`));
 assert.ok(page.includes('aria-busy={working}'));
});
test('seleccionar nuevamente el tipo de cliente no borra el formulario',()=>{
 assert.match(page,/if\(kind===next\)\{if\(openCapture\)setCaptureOpen\(true\);return;\}/);
 for(const kind of ['NUEVO','EXISTENTE']) assert.ok(page.includes(`selectClientKind('${kind}')`));
 assert.ok(page.includes("if(type==='CONTACTO'||(lines.length"));
 assert.ok(page.includes("clearOrder();setType('CONTACTO')"));
});
test('comprobación de disponibilidad invalida las respuestas anteriores a una edición',()=>{
 assert.match(page,/const version=availabilityVersion.current/);
 assert.match(page,/if\(version!==availabilityVersion.current\|\|controller.signal.aborted\)return;\s*setAvailability\(result\)/);
 assert.match(page,/availabilityVersion.current\+=1;setAvailability\(null\)/);
 for(const fragment of ['const addProduct=','const changeLine=','setLines(old=>old.filter']) assert.ok(page.slice(page.indexOf(fragment),page.indexOf(fragment)+400).includes('invalidateAvailability()'));
});
test('seguimiento distingue carga, fallo y vacío',()=>{
 for(const status of ['loading','error','success']) assert.ok(page.includes(`recentStatus==='${status}'`));
 assert.ok(page.includes("recentStatus==='success'&&recent.map"));
});
test('progreso semántico y estilos con tokens existentes',()=>{
 assert.match(page,/<progress[^>]*value=\{completion.complete\} max=\{completion.total\}/);
 assert.match(page,/aria-required=/);
 for(const token of ['--cjm-action','--cjm-on-action','--cjm-muted','--cjm-primary-soft']) assert.ok(css.includes(`var(${token})`));
});
