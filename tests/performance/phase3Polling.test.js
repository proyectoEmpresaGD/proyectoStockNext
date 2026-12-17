import test from 'node:test';
import assert from 'node:assert/strict';
import { startNonOverlappingPoll } from '../../src/utils/nonOverlappingPoll.js';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
function scheduler() {
    let tick, cleared = false;
    return { schedule(fn, ms) { assert.equal(ms, 100); tick = fn; return 42; }, unschedule(id) { assert.equal(id, 42); cleared = true; }, tick: () => tick(), cleared: () => cleared };
}
test('polling omite ticks simultáneos y reanuda después de completar', async () => {
    const s = scheduler(); let count = 0, release;
    const stop = startNonOverlappingPoll(() => { count++; return new Promise(r => { release = r; }); }, { ...s, intervalMs: 100 });
    const first = s.tick(); await s.tick(); await s.tick(); assert.equal(count, 1);
    release(); await first; const next = s.tick(); assert.equal(count, 2); release(); await next; stop();
    assert.equal(s.cleared(), true);
});
test('polling respeta visibilidad y cancela la petición al desmontar', async () => {
    const s = scheduler(); let visible = false, signal, release;
    const stop = startNonOverlappingPoll(sig => { signal = sig; return new Promise(r => { release = r; }); }, { ...s, intervalMs: 100, isVisible: () => visible });
    await s.tick(); assert.equal(signal, undefined); visible = true; const pending = s.tick(); stop(); assert.equal(signal.aborted, true); release(); await pending; await s.tick(); assert.equal(s.cleared(), true);
});
test('un error no bloquea la siguiente actualización', async () => {
    const s = scheduler(); let calls = 0, errors = 0;
    const stop = startNonOverlappingPoll(async () => { if (++calls === 1) throw Error('red'); }, { ...s, intervalMs: 100, onError: () => errors++ });
    await s.tick(); await s.tick(); assert.equal(calls, 2); assert.equal(errors, 1); stop();
});
test('integración estructural: reservas propaga señal y conserva intervalo y visibilidad', () => {
    const page = read('src/pages/reservas.jsx');
    assert.match(page, /startNonOverlappingPoll\(refreshReservationsQuietly/);
    assert.match(page, /intervalMs: RESERVAS_NEW_REFRESH_INTERVAL_MS/);
    assert.match(page, /reservasClient\.getReservas\(\{ token, signal \}\)/);
    assert.match(read('src/services/reservasClient.js'), /async getReservas\([\s\S]*?signal,\s*cache:/);
});
test('integración estructural: directorio cancela respuestas antiguas y difiere sugerencias', () => {
    const page = read('src/pages/paginaclients.jsx');
    assert.match(page, /if \(controller.signal.aborted\) return;\s*const currentClients/);
    assert.match(page, /detailRequestRef.current\?\.abort\(\)/);
    assert.match(page, /debounceMs=\{250\}/);
    assert.match(page, /setDebouncedSearchTerm\(searchTerm.trim\(\)\);\s*setCurrentPage\(1\)/);
    assert.match(read('src/pages/CatalogosPage.jsx'), /if \(!controller.signal.aborted\) setResult\(payload\)/);
});
