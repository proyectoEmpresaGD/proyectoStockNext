import test from 'node:test';
import assert from 'node:assert/strict';
import {montilla2027,missingMontillaDays,prepareMontilla2027} from '../../server/utils/montilla2027.js';
import {civilDay,countCompanyWorkingDays} from '../../server/utils/vacationDateRules.js';
import {previewDays,madridDay} from '../../src/utils/vacationPlanner.js';
const dates=Object.keys(montilla2027);
const festivos=dates.map(fecha=>({fecha,activa:true}));
const cfg={fechas_obligatorias:['12-24','12-31'],antelacion_minima_dias:21,max_dias_consecutivos:30};
const balance={year:2027,configuracion:cfg,festivos,dias_disponibles:22};
const preview=(a,b,today='2026-11-15')=>previewDays({fecha_inicio:'2027-'+a,fecha_fin:'2027-'+b},balance,today);
test('14 festivos, 12 entre semana y dos días de empresa aparte',()=>{
 assert.equal(dates.length,14);
 assert.equal(countCompanyWorkingDays('2027-01-01','2027-12-31',{nonWorkingDates:dates}),249);
 assert.equal(countCompanyWorkingDays('2027-01-01','2027-12-31',{nonWorkingDates:dates,mandatoryMmDd:cfg.fechas_obligatorias}),247);
 assert.deepEqual(missingMontillaDays(festivos),[]);
 assert.deepEqual(missingMontillaDays(festivos.filter(f=>f.fecha!=='2027-07-14')),['2027-07-14']);
});
for(const [a,b,n] of [['03-22','03-26',3],['07-12','07-16',4],['09-06','09-10',4],['12-23','12-31',5],['08-13','08-17',2],['01-06','01-06',0],['12-06','12-10',3]]){
 test('Vista y servidor coinciden del '+a+' al '+b,()=>{
    const r=preview(a,b);
    assert.equal(r.days,n);
    assert.equal(r.remaining,22-n);
    const local=key=>new Date('2027-'+key+'T00:00:00');
    assert.equal(countCompanyWorkingDays(local(a),local(b),{nonWorkingDates:dates.map(d=>new Date(d+'T00:00:00')),mandatoryMmDd:cfg.fechas_obligatorias}),n);
 });
}
test('Fechas civiles y cambio de año en Madrid',()=>{
 assert.equal(madridDay(new Date('2026-12-31T23:15Z')),'2027-01-01');
 assert.equal(civilDay(new Date(2026,8,7)),'2026-09-07');
 assert.equal(countCompanyWorkingDays('2026-09-07','2026-10-02',{nonWorkingDates:[new Date(2026,8,7)]}),19);
});
test('Bloqueo de fechas inválidas, invertidas, de fin de semana o sin plazo',()=>{
 assert.equal(preview('02-30','03-04').reason,'dates');
 assert.equal(preview('04-05','04-02').reason,'dates');
 assert.equal(preview('01-02','01-04').reason,'weekend');
 assert.equal(preview('01-04','01-05','2026-12-15').reason,'notice');
 assert.equal(preview('01-05','01-05','2026-12-15').valid,true);
 assert.equal(preview('02-01','03-05').reason,'balance');
});
test('Semilla parametrizada, sin reemplazo de fechas',async()=>{
 const calls=[];await prepareMontilla2027({query:async(...a)=>calls.push(a)});
 assert.match(calls[0][0],/2027, FALSE/);
 assert.match(calls[1][0],/ON CONFLICT \(fecha\) DO NOTHING/);
 assert.deepEqual(JSON.parse(calls[1][1][0]),montilla2027);
});
