import { usePortugueseLabel as useUiPortuguese } from "../../i18n/LanguageContext.jsx";
import React, { useEffect, useId, useRef } from 'react';
import { keepFocusInside } from '../../utils/keyboardFocus.js';
import { FiAlertTriangle } from 'react-icons/fi';
import InlineSpinner from './InlineSpinner.jsx';
import { useLanguage } from '../../i18n/LanguageContext.jsx';

export default function ConfirmDialog({
    title = 'Confirmar acción',
    message,
    onConfirm,
    onCancel,
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    loading = false,
    destructive = false,
    error = null,
}) {
    const uiPt = useUiPortuguese();
    const { t } = useLanguage();
    const titleId = useId();
    const messageId = useId();
    const dialogRef = useRef(null);
    const cancelButtonRef = useRef(null);
    const onCancelRef = useRef(onCancel);
    const loadingRef = useRef(loading);
    onCancelRef.current = onCancel;
    loadingRef.current = loading;

    useEffect(() => {
        const previouslyFocused = document.activeElement;
        const dialog = dialogRef.current;
        // El diálogo es el destino de foco si ambos botones están deshabilitados.
        (loadingRef.current ? dialogRef.current : cancelButtonRef.current)?.focus();
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                if (!loadingRef.current) {
                    onCancelRef.current?.();
                }
            } else if (event.key === 'Tab') {
                keepFocusInside(event, dialogRef.current);
            }
        };
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
            document.removeEventListener('keydown', onKeyDown, true);
            // No robar el foco si otra interacción ya lo ha desplazado.
            const active = document.activeElement;
            if (active === document.body || !active?.isConnected || dialog?.contains(active)) {
                if (previouslyFocused?.isConnected && !previouslyFocused.disabled && typeof previouslyFocused.focus === 'function') previouslyFocused.focus();
                else document.getElementById('main-content')?.focus();
            }
        };
    }, []);

    useEffect(() => {
        if (loading) dialogRef.current?.focus();
        else if (document.activeElement === dialogRef.current) cancelButtonRef.current?.focus();
    }, [loading]);

    return (
        <div className="cjm-modal-backdrop cjm-confirm-backdrop z-[1100]" role="presentation">
            <section
                ref={dialogRef}
                className="cjm-modal cjm-confirm-dialog sm:max-w-md"
                tabIndex={-1}
                role="alertdialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={messageId}
            >
                <div className="cjm-modal-body px-5 py-6 text-center sm:px-7 sm:py-7">
                    <span className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border cjm-confirm-icon ${
                        destructive
                            ? 'cjm-confirm-icon-danger'
                            : 'border-[var(--cjm-primary-border)] bg-[var(--cjm-primary-soft)] text-[var(--cjm-primary-deep)]'
                    }`}>
                        <FiAlertTriangle className="text-xl" aria-hidden="true" />
                    </span>
                    <h2 id={titleId} className="mt-4 text-lg font-semibold app-text">
                        {t(title)}
                    </h2>
                    <p id={messageId} className="cjm-muted cjm-confirm-message mt-2 text-sm leading-6">
                        {typeof message === 'string' ? t(message) : uiPt(message)}
                    </p>
                    {error && <p role="alert" className="cjm-confirm-error mt-4 rounded-xl px-3 py-2 text-sm leading-6">{typeof error === 'string' ? t(error) : uiPt(error)}</p>}
                    <div className="sr-only" role="status" aria-live="polite">{loading ? t('Procesando…') : ''}</div>
                </div>

                <div aria-busy={loading} className="cjm-modal-footer grid grid-cols-1 gap-2 border-t px-4 py-4 sm:grid-cols-2 sm:px-6">
                    <button
                        type="button"
                        ref={cancelButtonRef}
                        onClick={onCancel}
                        className="cjm-ghost-button"
                        disabled={loading}
                    >
                        {t(cancelLabel)}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className={destructive ? 'cjm-danger-button' : 'cjm-primary-button min-h-11 rounded-xl px-4 py-2.5 text-sm font-semibold'}
                        disabled={loading}
                    >
                        {loading && <InlineSpinner className="h-4 w-4" srLabel={t('Procesando')} />}
                        {loading ? t('Procesando…') : t(confirmLabel)}
                    </button>
                </div>
            </section>
        </div>
    );
}
