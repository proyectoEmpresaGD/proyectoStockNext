import test from 'node:test';
import assert from 'node:assert/strict';
import {fairWeeks,fairs2027} from '../../src/utils/fairWeeks.js';
import {previewDays} from '../../src/utils/vacationPlanner.js';
import {prepareFairBlocks2027} from '../../server/utils/fairBlocks2027.js';
const periods=fairs2027.map(([motivo,start,end])=>({motivo,...fairWeeks(start,end)}));
const b={year:2027,festivos:[],dias_disponibles:22,configuracion:{max_dias_consecutivos:30},bloqueos:periods};
function preview(fecha_inicio,fecha_fin=fecha_inicio) {
    return previewDays({fecha_inicio,fecha_fin},b,'2026-10-01');
}
for (const [i,[start,end]] of [['2027-01-04','2027-01-24'],['2027-01-25','2027-02-14'],['2027-09-20','2027-10-10']].entries()){
 test(periods[i].motivo+' · tres semanas completas e inclusivas',()=>{
    assert.equal(periods[i].fecha_inicio,start);
    assert.equal(periods[i].fecha_fin,end);
    assert.equal(preview(start).reason,'blocked');
    assert.equal(preview(end).reason,'blocked');
    assert.equal(preview(fairs2027[i][1]).valid,false);
 });
}
test('Un periodo que empieza antes y acaba después queda bloqueado',()=>{
 assert.equal(preview('2027-09-17','2027-10-11').reason,'blocked');
 assert.equal(preview('2027-01-22','2027-01-26').blocks.length,2);
});
test('No afecta al primer lunes tras el bloqueo ni al viernes anterior',()=>{
 for (const d of ['2027-02-15','2027-09-17','2027-10-11']) assert.equal(preview(d).valid,true);
});
test('Eventos entre semanas y fechas inválidas',()=>{
 assert.deepEqual(fairWeeks('2027-04-04','2027-04-05'),{fecha_inicio:'2027-03-22',fecha_fin:'2027-04-18'});
 assert.equal(fairWeeks('2027-02-29','2027-03-01'),null);
 assert.equal(fairWeeks('2027-03-02','2027-03-01'),null);
});
test('Servidor y formulario parten de las mismas ferias. La carga tiene marca de auditoría.', async()=>{
 let sql='';
 await prepareFairBlocks2027({query:async text=>{sql=text;}});
 for (const [name,start,end] of fairs2027) {
    assert.ok(sql.includes(name) && sql.includes(start) && sql.includes(end));
 }
 assert.match(sql,/SELECT NULL, p.desde, p.hasta, p.motivo, TRUE/);
 assert.match(sql,/NOT EXISTS .*ferias_globales_2027_v1/);
});
