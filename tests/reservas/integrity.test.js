import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateStockForReservation, lockReservationWrites, madridDate } from '../../server/utils/reservationIntegrity.js';
import { requireReservationWrite } from '../../server/utils/reservationPermissions.js';
const line = (n, lot='L1') => ({codprodu:'ARE1',lotereservado:lot,stockreservado:n});
const data = (...productos) => ({codcliente:'001',productos});
function fakeDb({stock=10, booked=0, client=true, rows=1}={}) {
  const calls=[];
  return {calls, async query(sql,args=[]) {
    calls.push({sql,args});
    if (sql.includes('pg_advisory_xact_lock')) return {rows:[]};
    if (sql.includes('FROM clientes')) return {rows:client?[{}]:[]};
    if (sql.includes('FOR UPDATE')) return {rows:Array.from({length:rows},()=>({stockactual:String(stock)}))};
    if (sql.includes('AS suficiente')) return {rows:[{suficiente:args[3].reduce((sum,n)=>sum+Number(n),0)<=Number(args[4])-booked}]};
    throw Error('SQL inesperado');
  }};
}
test('suma cantidades repetidas antes de confirmar stock y rechaza exceso',async()=>{
 const db=fakeDb();
 await assert.rejects(validateStockForReservation(db,data(line(6),line(5))),{status:409});
 assert.deepEqual(db.calls.at(-1).args[3],['6','5']);
});
test('respeta cantidades ya reservadas, permite editar descontando solo la propia',async()=>{
 const db=fakeDb({booked:3});
 await validateStockForReservation(db,data(line(7)),55);
 assert.equal(db.calls.at(-1).args[2],55);
 await assert.rejects(validateStockForReservation(db,data(line(8))),{status:409});
});
test('no admite cliente inexistente ni lote ausente o ambiguo',async()=>{
 for (const options of [{client:false},{rows:0},{rows:2}]) await assert.rejects(validateStockForReservation(fakeDb(options),data(line(1))),{status:409});
});
test('bloqueo de escritura de transacción y orden estable de lotes',async()=>{
 const db=fakeDb();
 await lockReservationWrites(db);
 await validateStockForReservation(db,data(line(1,'Z'),line(1,'A')));
 assert.match(db.calls[0].sql,/pg_advisory_xact_lock/);
 assert.deepEqual(db.calls.filter(c=>c.sql.includes('FOR UPDATE')).map(c=>c.args[1]),['A','Z']);
});
test('almacén y compras no pueden escribir; perfiles de gestión conservan permiso de ruta',()=>{
 for (const role of ['almacen','compras','']) {
  let passed=false,status;
  const res={status(n){status=n;return this;},json(){}};
  requireReservationWrite({user:{role}},res,()=>{passed=true;});
  assert.equal(passed,false);assert.equal(status,403);
 }
 for (const role of ['ventas','admin','comercial']) {
  let passed=false;requireReservationWrite({user:{role}},{},()=>{passed=true;});assert.equal(passed,true);
 }
});
test('fecha de Madrid cerca de medianoche',()=>assert.equal(madridDate(new Date('2026-12-16T23:45:00Z')),'2026-12-17'));
test('las tres escrituras usan transacción bloqueada; edición y borrado verifican versión',()=>{
 const source=readFileSync(new URL('../../server/models/Postgres/reservas.js',import.meta.url),'utf8');
 for (const name of ['setReservas','updateReservas','deleteReservas']) {
  const section=source.split('static async '+name)[1].split('static async ')[0];
  assert.match(section,/BEGIN ISOLATION LEVEL READ COMMITTED/);
  assert.match(section,/await lockReservationWrites\(client\)/);
  assert.match(section,/COMMIT/);
  if(name!=='setReservas') assert.match(section,/checkVersion\(current,/);
  if(name!=='deleteReservas') assert.match(section,/await validateStockForReservation\(client, reserva/);
 }
 assert.match(source,/reserva.usuario = current.usuario/);
});
