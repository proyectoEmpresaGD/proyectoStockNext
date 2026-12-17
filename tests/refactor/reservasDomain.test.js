import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateLotsByQuantity, groupReservaProductsForEdit, getSelectedLotsTotal,
  escapeHtml, isReservaActiva, normalizeNumber, getUserRole,
} from '../../src/features/reservas/reservasDomain.js';

test('reserva: prioriza el lote suficiente más pequeño sin mutar el inventario', () => {
  const lotes = [
    { codlote: 'M', stockdisponible: '12', stocktotal: 15, stockreservado: 3 },
    { codlote: 'S', stockdisponible: '5', stocktotal: 6, stockreservado: 1 },
    { codlote: 'L', stockdisponible: '20', stocktotal: 25, stockreservado: 5 },
  ];
  const original = structuredClone(lotes);
  assert.deepEqual(allocateLotsByQuantity({ lotes, metrosSolicitados: 4 }), [
    { codlote: 'S', stockreservado: 4, stockdisponible: 5, stocktotal: 6, stockreservadoPrevio: 1 },
  ]);
  assert.deepEqual(lotes, original);
});

test('reserva: reparte metros entre lotes cuando ninguno basta por sí solo', () => {
  assert.deepEqual(allocateLotsByQuantity({ metrosSolicitados: 8, lotes: [
    { codlote: 'A', stockdisponible: 4, stocktotal: 10, stockreservado: 6 },
    { codlote: 'B', stockdisponible: 3, stocktotal: 5, stockreservado: 2 },
    { codlote: 'C', stockdisponible: 2, stocktotal: 2, stockreservado: 0 },
  ] }), [
    { codlote: 'A', stockreservado: 4, stockdisponible: 4, stocktotal: 10, stockreservadoPrevio: 6 },
    { codlote: 'B', stockreservado: 3, stockdisponible: 3, stocktotal: 5, stockreservadoPrevio: 2 },
    { codlote: 'C', stockreservado: 1, stockdisponible: 2, stocktotal: 2, stockreservadoPrevio: 0 },
  ]);
});

test('reserva: sin metros o sin stock no asigna lotes', () => {
  assert.deepEqual(allocateLotsByQuantity({ metrosSolicitados: 0, lotes: [{ codlote: 'A', stockdisponible: 7 }] }), []);
  assert.deepEqual(allocateLotsByQuantity({ metrosSolicitados: 5, lotes: [] }), []);
  assert.deepEqual(allocateLotsByQuantity({ metrosSolicitados: 5, lotes: null }), []);
});

test('reserva: reagrupar para edición respeta producto, código de lote y cantidades', () => {
  const grouped = groupReservaProductsForEdit([
    { codprodu: ' ar1 ', lotereservado: 'L01', stockreservado: '1.5', desprodu: 'Prueba' },
    { codprodu: 'AR1', lotereservado: 'L02', stockreservado: '2.5', desprodu: 'Prueba' },
    { codprodu: 'AR2', lotereservado: 'L01', stockreservado: 0 },
  ]);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].codprodu, 'AR1');
  assert.equal(grouped[0].metrosSolicitados, 4);
  assert.deepEqual(grouped[0].selectedLots.map((l) => l.codlote), ['L01', 'L02']);
  assert.equal(getSelectedLotsTotal(grouped[0].selectedLots), 4);
  assert.equal(groupReservaProductsForEdit([]).length, 1);
});

test('reserva: etiquetas de impresión escapan contenido y los roles se normalizan', () => {
  assert.equal(escapeHtml(`<a href="x">&'`), '&lt;a href=&quot;x&quot;&gt;&amp;&#039;');
  assert.equal(getUserRole({ role: '  ALMACEN  ' }), 'almacen');
  assert.equal(normalizeNumber('no-numérico'), 0);
});

test('reserva: una reserva vencida no sigue activa si la respuesta quedó cacheada', () => {
  assert.equal(isReservaActiva({ activa: false, fechavencimientoreserva: '2099-01-01' }), false);
  assert.equal(isReservaActiva({ activa: true, fechavencimientoreserva: '2020-01-01' }), false);
});
