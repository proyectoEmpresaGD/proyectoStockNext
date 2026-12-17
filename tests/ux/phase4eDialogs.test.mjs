import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { translate } from '../../src/i18n/translations.js';
import { getVisibleFocusable, keepFocusInside } from '../../src/utils/keyboardFocus.js';

const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const dialog = read('src/components/common/ConfirmDialog.jsx');
const reservas = read('src/pages/reservas.jsx');
const users = read('src/pages/gestionusuarios.jsx');
const vacation = read('src/components/vacaciones/VacationYearSettings.jsx');
const css = read('src/styles/phase4-design.css');
const rootCss = read('src/index.css');

const control = ({ tabIndex = 0, disabled = false, visibility = 'visible' } = {}) => ({
    tabIndex,
    hasAttribute: () => false,
    matches: selector => selector === ':disabled' && disabled,
    closest: () => null,
    getClientRects: () => [{}],
    ownerDocument: { defaultView: { getComputedStyle: () => ({ visibility }) } },
    focus() { this.focused = true; },
});
const panel = items => ({ querySelectorAll: () => items, contains: item => items.includes(item), focus() { this.focused = true; } });
const tab = shiftKey => ({ key: 'Tab', shiftKey, preventDefault() { this.prevented = true; } });

test('focus excludes negative tabindex, disabled fieldset controls and invisible elements', () => {
    const available = control();
    assert.deepEqual(getVisibleFocusable(panel([
        control({tabIndex: -1}), control({disabled: true}), control({visibility: 'hidden'}), control({visibility: 'collapse'}), available,
    ])), [available]);
});

test('Tab and Shift+Tab move from the programmatically focused dialog to its controls', () => {
    const first = control(), last = control();
    const container = panel([first, last]);
    const forward = tab(false), reverse = tab(true);
    keepFocusInside(forward, container, container);
    keepFocusInside(reverse, container, container);
    assert.ok(forward.prevented && reverse.prevented);
    assert.ok(first.focused && last.focused);
});

test('a dialog with disabled actions retains focus until processing finishes', () => {
    const first = control({disabled: true}), last = control({disabled: true});
    const container = panel([first, last]);
    const event = tab(false);
    keepFocusInside(event, container, container);
    assert.ok(event.prevented && container.focused);
    first.matches = () => false;
    const next = tab(false);
    keepFocusInside(next, container, container);
    assert.ok(next.prevented && first.focused);
});

test('shared confirmation has accessible identifiers, processing state and visible failure message', () => {
    for (const token of ['role="alertdialog"', 'aria-modal="true"', 'tabIndex={-1}', 'aria-busy={loading}', 'aria-live="polite"', 'role="alert"', 't(confirmLabel)', 't(cancelLabel)', 'dialogRef.current?.focus()', 'previouslyFocused?.isConnected']) assert.ok(dialog.includes(token), token);
    assert.equal((dialog.match(/disabled=\{loading\}/g) || []).length, 2);
    assert.match(dialog, /event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*if \(!loadingRef\.current\)/);
    assert.match(dialog, /document\.addEventListener\('keydown', onKeyDown, true\)/);
    assert.match(dialog, /document\.removeEventListener\('keydown', onKeyDown, true\)/);
});

test('reservation deletion is guarded before the request and releases the lock in finally', () => {
    assert.match(reservas, /if \(!idreserva \|\| deleteReservationLock\.current\) return;\s*deleteReservationLock\.current = true;\s*setDeletingReservation\(true\);/);
    assert.match(reservas, /await reservasClient\.deleteReserva\(\{ token, idreserva, version: reservationToDelete\.version \}\)/);
    assert.match(reservas, /finally \{\s*deleteReservationLock\.current = false;\s*setDeletingReservation\(false\);\s*setReservationToDelete\(null\)/);
    assert.match(reservas, /loading=\{deletingReservation\}/);
});

test('user deletion has a synchronous lock and keeps server failure feedback in the confirmation', () => {
    assert.match(users, /if \(!pendingDeleteUser\?\.id \|\| deleteUserLock\.current\) return;\s*deleteUserLock\.current = true;/);
    assert.match(users, /method: 'DELETE',\s*headers: authHeaders/);
    assert.match(users, /finally \{\s*deleteUserLock\.current = false;\s*setDeleting\(false\)/);
    assert.match(users, /loading=\{deleting\}\s*error=\{errorMessage\}/);
});

test('annual vacation confirmation cannot apply to a different year or token and keeps POST contract', () => {
    assert.doesNotMatch(vacation, /window\.confirm/);
    assert.match(vacation, /setPendingYearAction\(\{ action, year, token \}\)/);
    assert.match(vacation, /pendingYearAction\?\.year === year && pendingYearAction\?\.token === token/);
    assert.match(vacation, /if \(!currentConfirmation \|\| yearActionLock\.current \|\| loading \|\| saving\) return/);
    assert.match(vacation, /yearActionLock\.current = true;\s*setYearAction\(action\)/);
    assert.match(vacation, /fetch\(`\$\{apiBase\}\/api\/vacaciones\/year-config\/\$\{year\}\/\$\{action\}`, \{\s*method: 'POST'/);
    assert.match(vacation, /finally \{\s*yearActionLock\.current = false;\s*setYearAction\(''\);\s*setPendingYearAction\(null\)/);
    assert.match(vacation, /onConfirm=\{runYearAction\}/);
});

test('confirmation wording is bilingual and preserves identifiers and years', () => {
    assert.equal(translate('en','Procesando…'), 'Processing…');
    assert.equal(translate('en','Cerrar ejercicio {year}', {year:2026}), 'Close year 2026');
    assert.equal(translate('en','Reabrir ejercicio {year}', {year:2027}), 'Reopen year 2027');
    assert.equal(translate('en','¿Seguro que quieres eliminar a {user}? Esta acción no se puede deshacer.', {user:'TEST_USER'}), 'Are you sure you want to delete TEST_USER? This action cannot be undone.');
    assert.equal(translate('en','Se eliminará la reserva {id} y sus productos asociados. Esta acción no se puede deshacer.', {id:123}), 'Reservation 123 and its associated products will be deleted. This action cannot be undone.');
});

test('shared styles preserve scrolling, safe areas and theme-aware alert and toast colors', () => {
    assert.match(css, /\.cjm-confirm-message \{ white-space: pre-line; overflow-wrap: anywhere; \}/);
    assert.match(css, /\.cjm-confirm-error \{\s*color: var\(--cjm-danger-text\)/);
    assert.match(css, /\.cjm-confirm-icon-danger \{\s*color: var\(--cjm-danger-text\)/);
    assert.match(css, /\.cjm-confirm-dialog \.cjm-modal-footer \{ padding-bottom: max\(1rem, env\(safe-area-inset-bottom\)\)/);
    assert.match(css, /prefers-reduced-motion: reduce/);
    assert.match(rootCss, /\.Toastify__toast\.cjm-toast \{/);
    assert.match(rootCss, /:root\[data-theme='dark'\] \.cjm-toast \{\s*--toastify-icon-color-success: #a2e3c9/);
    assert.match(rootCss, /\.cjm-toast \.Toastify__close-button:focus-visible/);
});
