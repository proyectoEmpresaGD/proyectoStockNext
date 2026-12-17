import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
const page = read('src/pages/reservas.jsx');
test('all three views distinguish query failures from empty results',()=>{
 assert.equal((page.match(/<QueryError message=\{uiPt\("No se pudieron cargar las reservas\."\)\} onRetry=\{loadReservas\}/g)||[]).length,3);
 assert.equal((page.match(/<QueryLoading message=/g)||[]).length,3);
 assert.match(page,/if \(!Array\.isArray\(data\)\) throw/);
});
test('failed or pending query hides all four totals',()=>{
 assert.equal((page.match(/loading \|\| listError \? "—"/g)||[]).length,4);
});
test('list requests cancelled on replacement and cleanup, poll reconciles all reservations and can recover after failure',()=>{
 assert.match(page,/listRequest\.current\?\.abort\(\)/);
 assert.match(page,/return \(\) => listRequest\.current\?\.abort\(\)/);
 assert.match(page,/if \(!token \|\| loading \|\| saveLock\.current \|\| deleteReservationLock\.current \|\| listRequest\.current\) return/);
 assert.match(read('src/services/reservasClient.js'),/async getReservas\(\{ token, signal \}\)[\s\S]*?signal,/);
});
test('save guard acquired before request and released in finally',()=>{
 const submit=page.slice(page.indexOf('const handleSubmit'),page.indexOf('const handleDelete'));
 assert.match(submit,/if \(saveLock\.current\) return;\s*saveLock\.current = true;/);
 assert.match(submit,/finally \{\s*saveLock\.current = false;/);
});
test('responsive KPI layout scoped to reservations and translations available',()=>{
 assert.match(read('src/styles/phase5-modules.css'),/\.cjm-phase5-reservas-overview \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
 assert.match(read('src/i18n/translations.js'),/"No se pudieron cargar las reservas\.": "Could not load reservations\."/);
});
