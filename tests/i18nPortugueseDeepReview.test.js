import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { english, portuguese, translate, translatePortugueseLabel, translatePortugueseCurrent } from '../src/i18n/translations.js';
import { localizeVacationHeaders, localizeVacationRequestStatus } from '../server/services/hrExportLanguage.js';
import { summarize } from '../scripts/novedades.mjs';
import { formatDayLabel } from '../src/components/agenda2/agendaUtils.js';
const slots = s => [...s.matchAll(/\{[A-Za-z_][A-Za-z0-9_]*\}/g)].map(m=>m[0]).sort();
test('all Portuguese strings preserve interpolation placeholders, and existing English keys are present', () => {
  for (const [source, target] of Object.entries(portuguese)) {assert.ok(target.trim(),source);assert.deepEqual(slots(source),slots(target),source);}
  for (const k of Object.keys(english)) assert.ok(Object.hasOwn(portuguese,k),k);
});
test('new display translations do not change labels in ES or EN, data values or React children', () => {
  for(const lang of ['es','en']) assert.equal(translatePortugueseLabel(lang,'Comprar ahora'),'Comprar ahora');
  const obj={id:'ARE00042',code:'H'};
  assert.strictEqual(translatePortugueseLabel('pt',obj),obj);
  assert.equal(translatePortugueseLabel('pt','ARE00042'),'ARE00042');
  assert.equal(translatePortugueseLabel('pt','Código {p0}',{p0:'A-42'}),'Código A-42');
  assert.equal(translatePortugueseLabel('pt',' · Abonos: {p0}',{p0:'10 €'}),' · Notas de crédito: 10 €');
  assert.equal(translatePortugueseLabel('pt','  Comprar ahora  '),'  Comprar agora  ');
});
test('Portuguese labels in actual modules', () => {
  for(const [key,value] of [
    ['Comprar ahora','Comprar agora'],['Cualquier estado','Qualquer estado'],
    ['Operaciones · Almacén','Operações · Armazém'],['techSheet','Ficha técnica'],
    ['Importe bruto del ERP','Valor bruto do ERP'],['Nueva entrada en CJM','Nova entrada na CJM'],
    ['Número de ticket / factura','Número do recibo / fatura'],['No se pudo cargar la información.','Não foi possível carregar a informação.'],
    ['Reunión','Reunião'],['Alemania','Alemanha'],
  ]) assert.equal(translate('pt',key),value,key);
});
test('all 287 historical news items have an exact Portuguese entry', () => {
  const history=JSON.parse(readFileSync(new URL('../src/features/novedades/historial.json',import.meta.url)));
  const pt=JSON.parse(readFileSync(new URL('../src/features/novedades/historial.pt.json',import.meta.url)));
  assert.equal(history.length,287);
  for(const row of history) assert.ok(Object.hasOwn(pt,row.text)&&pt[row.text].trim(),row.v);
});
test('future news supports explicit Portuguese public text but never publishes private commits', () => {
  const [row]=summarize([{date:'2027-01-01',message:'Versión 4.0\nNovedades: Nuevo filtro\nNovedades-PT: Novo filtro\nprivado',files:[]}]);
  assert.equal(row.text,'Nuevo filtro');assert.equal(row.textPt,'Novo filtro');
  assert.ok(!JSON.stringify(row).includes('privado'));
});
test('vacation CSV presentation is optional and does not change codes or input array', () => {
  const cols=['ID','Empleado','Inicio','Días','Estado','Comentario RRHH'];
  assert.deepEqual(localizeVacationHeaders(cols,'pt'),['ID','Colaborador','Início','Dias','Estado','Comentário dos RH']);
  assert.strictEqual(localizeVacationHeaders(cols,'es'),cols);
  assert.equal(localizeVacationRequestStatus('aprobada','pt'),'Aprovado');
  assert.equal(localizeVacationRequestStatus('aprobada','es'),'aprobada');
  assert.equal(localizeVacationRequestStatus('ERP_CODE','pt'),'ERP_CODE');
});
test('agenda and notification language follow active account',()=>{
  const prev=globalThis.document;try{globalThis.document={documentElement:{lang:'pt'}};assert.match(formatDayLabel('2024-01-01T10:00:00'),/segunda/i);assert.equal(translatePortugueseCurrent('Comprar ahora'),'Comprar agora');globalThis.document.documentElement.lang='es';assert.equal(translatePortugueseCurrent('Comprar ahora'),'Comprar ahora');}finally{if(prev===undefined)delete globalThis.document;else globalThis.document=prev;}
});
