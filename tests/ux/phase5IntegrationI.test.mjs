import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (name) => readFileSync(path.join(root, name), 'utf8');
const reservas = read('src/pages/reservas.jsx');
const entradas = read('src/pages/EntradasPages.jsx');
const facturacion = read('src/pages/FacturacionAnalyticsPage.jsx');
const css = read('src/styles/phase5-modules.css');

test('El nuevo diseño se carga después de la Fase 4 y se limita a las pantallas autorizadas', () => {
  const main = read('src/main.jsx');
  assert.match(main, /import '\.\/styles\/phase4-design\.css'[\s\S]*import '\.\/styles\/phase5-modules\.css'/);
  for (const klass of ['cjm-phase5-reservas','cjm-phase5-entradas','cjm-phase5-facturacion']) {
    assert.ok(css.includes(`.cjm-design-2026 .${klass}`), `${klass} no está acotada`);
  }
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /max-width: 767px/);
  assert.match(css, /max-width: 390px/);
});

test('Reservas conserva carga, actualización, vencimiento y reserva por producto/lote', () => {
  for (const part of [
    /reservasClient\.getReservas\(/, /refreshReservationsQuietly/,
    /listRevision/, /getMaxReservaVencimientoDate/, /getSelectedLotsTotal\(/,
    /allocateLotsByQuantity\(/, /getClienteLabel\(/, /handleSubmit/,
    /handlePrintReserva\(/, /ConfirmDialog/,
  ]) assert.match(reservas, part);
  assert.match(reservas, /isAlmacenUser\s*=\s*\['almacen', 'compras'\]/);
  assert.match(reservas, /!isAlmacenUser\s*&&\s*activeView === 'gestion'/);
  assert.match(reservas, /!isAlmacenUser\s*&&\s*activeView === 'rapida'/);
});

test('Reservas introduce lectura operativa y controles de vistas accesibles', () => {
  assert.match(reservas, /className="reservas-modern cjm-phase5-reservas" variant="operational"/);
  assert.match(reservas, /aria-pressed=\{activeView === 'gestion'\}/);
  assert.match(reservas, /aria-pressed=\{activeView === 'rapida'\}/);
  assert.match(reservas, /aria-label=\{translateCurrent\('Buscar producto, descripción, lote o reserva\.\.\.'\)\}/);
  assert.match(reservas, /aria-label=\{translateCurrent\('Buscar producto, usuario, lote o cliente\.\.\.'\)\}/);
  assert.match(css, /\.reservas-kpi-success/);
  assert.match(css, /\.reservas-data-table/);
  assert.match(css, /\.cjm-phase5-reservas-view-switch/);
});

test('Entradas conserva albaranes, filtro por fecha, stock y notificaciones', () => {
  for (const fragment of [
    /VITE_CJM_ENTRADAS_REALES/, /useStockActivity\(/, /groupConfirmedReceipts/,
    /setSelectedDate\(/, /sortStockActivity/, /PAGE_SIZE = 12/,
    /EntryLotDetails/, /onCopy\(entry\.codprodu\)/,
    /markTodayRead/, /\/stock\?buscar=\$\{encodeURIComponent\(entry\.codprodu\)\}/,
    /canViewStock &&/, /role="alert"/, /aria-label="Paginación de entradas"/,
  ]) assert.match(entradas, fragment);
});

test('Entradas conserva acciones y habilita dianas táctiles con indicadores accesibles', () => {
  assert.match(entradas, /className="cjm-phase5-entradas" variant="operational"/);
  assert.match(entradas, /cjm-phase5-entry-filters/);
  assert.match(entradas, /cjm-phase5-entry-card/);
  assert.match(entradas, /aria-busy=\{loading\}/);
  assert.match(entradas, /aria-pressed=\{isToday\}/);
  assert.match(entradas, /aria-pressed=\{view === 'all'\}/);
  assert.match(css, /\.cjm-phase5-entry-action\s*\{[\s\S]*?min-height: 44px;[\s\S]*?min-width: 44px;/);
});

test('Facturación preserva filtros, comparación de periodos, tablas y exportaciones', () => {
  for (const fragment of [
    /analyticsClient\s*\.getDashboard\(/, /analyticsClient\s*\.getInvoices\(/,
    /INVOICE_EXPORT_COLUMNS/, /exportRowsToCsv\(/, /reconcileSeriesSummary\(/,
    /SALES_SERIES_CONFIG/, /applyBusinessUnit\(/, /setFilters\(/,
    /activeFilterChips/, /showInvoiceTotal/, /compareYear/,
    /facturacion-data-table/, /selectedInvoice/, /FacturacionAnalyticsPageInner/,
  ]) assert.match(facturacion, fragment);
  assert.match(read('src/App.jsx'), /<ProtectedRoute><FacturacionAnalyticsPage \/><\/ProtectedRoute>/);
});

test('Facturación se adapta al sistema visual sin ocultar filtros ni reemplazar tablas', () => {
  assert.match(facturacion, /facturacion-modern cjm-page cjm-phase5-facturacion/);
  assert.match(facturacion, /cjm-phase5-invoice-filters/);
  assert.match(facturacion, /cjm-phase5-invoice-context/);
  assert.match(facturacion, /cjm-phase5-invoice-filter-chip/);
  assert.match(facturacion, /aria-label=\{t\('Secciones de facturación'\)\}/);
  assert.match(facturacion, /aria-pressed=\{tab === t\.key\}/);
  assert.match(css, /\.cjm-phase5-invoice-tabs button\[aria-pressed='true'\]/);
  assert.match(css, /\.cjm-phase5-facturacion \.facturacion-data-table/);
  assert.doesNotMatch(css, /display:\s*none[^;]*;\s*\/\* facturacion/i);
});

test('Se añade la traducción de la navegación de facturación sin cambiar la infraestructura', () => {
  const i18n = read('src/i18n/translations.additional.js');
  assert.match(i18n, /"Secciones de facturación": "Billing sections"/);
  assert.match(facturacion, /const \{ t \} = useLanguage\(\)/);
});
