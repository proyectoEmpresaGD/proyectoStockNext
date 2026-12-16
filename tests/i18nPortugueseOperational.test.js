import test from 'node:test';
import assert from 'node:assert/strict';
import { translate, portuguese } from '../src/i18n/translations.js';
import { portugueseFeedback } from '../src/i18n/translations.portuguese.feedback.js';
import { localizeVacationNotice } from '../src/i18n/vacationNotices.js';
import { INVOICE_EXPORT_COLUMNS, SERIES_EXPORT_COLUMNS, exportRowsToCsv } from '../src/utils/facturacionMejoras.js';

test('feedback dictionary preserves every interpolation placeholder', () => {
  const tokens = s => [...s.matchAll(/\{[a-zA-Z_][a-zA-Z0-9_]*\}/g)].map(m=>m[0]).sort();
  for (const [source, target] of Object.entries(portugueseFeedback)) assert.deepEqual(tokens(target), tokens(source), source);
});
test('runtime feedback translates dynamic system phrases while preserving their values', () => {
  assert.equal(translate('pt','La solicitud debe hacerse con al menos 10 días de antelación.'),'O pedido deve ser apresentado com pelo menos 10 dias de antecedência.');
  assert.equal(translate('pt','No se ha podido cargar el control de stock (HTTP 503).'),'Não foi possível carregar o controlo de stock (HTTP 503).');
  assert.equal(translate('pt','El rango coincide con un bloqueo activo: motivo original.'),'O intervalo coincide com um bloqueio ativo: motivo original.');
  assert.equal(translate('pt','No se puede cerrar 2027: quedan 1 solicitud pendiente y 2 peticiones de cambio pendientes.'),'Não é possível encerrar 2027: existem 1 pedido pendente e 2 pedidos de alteração pendentes.');
  assert.equal(translate('es','No se ha podido cargar el control de stock (HTTP 503).'),'No se ha podido cargar el control de stock (HTTP 503).');
  assert.equal(translate('pt','ARE-001.42'),'ARE-001.42');
  assert.equal(translate('pt','SGA_INVALID_FIELD'),'SGA_INVALID_FIELD');
});
test('historic HR notice translations use correct grammar and preserve names and free text', () => {
  const row=Object.freeze({id:9,titulo:'Nueva solicitud de vacaciones',mensaje:'Ana García ha solicitado 2 días (2027-01-03 - 2027-01-04).',leida:false});
  assert.deepEqual(localizeVacationNotice('pt',row),{...row,titulo:'Novo pedido de férias',mensaje:'Ana García pediu 2 dias (2027-01-03 - 2027-01-04).'});
  assert.strictEqual(localizeVacationNotice('es',row),row);
  assert.strictEqual(localizeVacationNotice('en',row),row);
  const review={titulo:'Solicitud de vacaciones aprobada',mensaje:'Tu solicitud del 2027-01-03 al 2027-01-04 ha sido aprobada. Comentario de RRHH: Revisar agenda.'};
  assert.equal(localizeVacationNotice('pt',review).mensaje,'O seu pedido de 2027-01-03 a 2027-01-04 foi aprovado. Comentário dos RH: Revisar agenda.');
  const unknown={titulo:'Nota personal',mensaje:'Texto original'};
  assert.strictEqual(localizeVacationNotice('pt',unknown),unknown);
});
test('CSV billing export localizes every heading and boolean without changing codes, amounts or protection', () => {
  const t = value=>translate('pt',value);
  for(const [,label] of [...INVOICE_EXPORT_COLUMNS,...SERIES_EXPORT_COLUMNS]) assert.ok(Object.hasOwn(portuguese,label),label);
  const rows=[{serie:'A',nfacventa:'00001',razentre:'=TEST',impbruto:-12.25,es_rectificativa:true}];
  const csv=exportRowsToCsv(rows,INVOICE_EXPORT_COLUMNS,{t});
  assert.match(csv,/Número da fatura/);
  assert.match(csv,/Denominação social/);
  assert.match(csv,/"00001"/);
  assert.match(csv,/"'=TEST"/);
  assert.match(csv,/-12,25/);
  assert.match(csv,/;Sim;/);
  assert.match(exportRowsToCsv(rows,INVOICE_EXPORT_COLUMNS),/;Sí;/);
  assert.match(exportRowsToCsv([],SERIES_EXPORT_COLUMNS,{t,compareYear:2026}),/Valor anterior \(€\) 2026/);
});

test('expense PDF translates its fixed headings, fiscal disclaimer and footer while preserving original records', async () => {
  const { buildExpensePdf } = await import('../src/features/gastos/expensePdf.js');
  const { demoExpense, validateExpense } = await import('../server/services/expenseRules.js');
  const draft = demoExpense();
  const valid = validateExpense(draft);
  // An isolated PDF recorder verifies the rendered text, without network or ERP.
  class Recorder {
    lines = []; pages = 1;
    setFont() {} setFontSize() {} setTextColor() {} splitTextToSize(value) { return [value]; }
    text(value) { this.lines.push(value); } addPage() { this.pages++; }
    getNumberOfPages() { return this.pages; } setPage() {}
  }
  const record={status:'FINALIZED_TEST',document_number:'TEST-001',snapshot:{...valid,valid:true,draft},images:[]};
  const orig = JSON.stringify(record);
  const pdf=buildExpensePdf(record,Recorder,null,'pt');
  const out=pdf.lines.join('\n');
  assert.match(out,/CJM \| FATURA DE DESPESAS/);
  assert.match(out,/SEM VALIDADE FISCAL/);
  assert.match(out,/Código do fornecedor: DEMO-PROV/);
  assert.match(out,/TOTAL DA FATURA:/);
  assert.match(out,/Sem registo no ERP/);
  assert.match(out,/TEST-001/);
  assert.ok(out.includes(draft.supplierName));
  assert.equal(JSON.stringify(record),orig);
});
