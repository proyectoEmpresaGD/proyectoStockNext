import { getActiveLocale } from '../../i18n/locale.js';
import { usePortugueseLabel } from '../../i18n/LanguageContext.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import { Bell, CheckCheck, ArrowUpRight, PackageSearch, Volume2, VolumeX, MonitorSmartphone, RefreshCw, AlertCircle } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useStockActivity } from './StockActivityContext.jsx';
import { useEntryT } from './entryCopy.js';
import { playActivitySound } from './notificationSound.js';

export default function StockActivityBell() {
    const ptLabel = usePortugueseLabel();
    const { canView, notifications, unreadCount, markAllRead, markRead, soundEnabled, changeSoundEnabled, desktopEnabled, changeDesktopEnabled, receiptMode, error, refresh, lastUpdated } = useStockActivity();
    const t = useEntryT();
    const detectionTime = (value) => value && Number.isFinite(Date.parse(value))
        ? new Date(value).toLocaleTimeString(getActiveLocale(), { hour: '2-digit', minute: '2-digit' }) : null;
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState('all');
    const [visibleCount, setVisibleCount] = useState(20);
    const wrapperRef = useRef(null);
    const triggerRef = useRef(null);
    const panelRef = useRef(null);
    const panelId = useId();
    const location = useLocation();
    const [soundWarning, setSoundWarning] = useState(false);
    const [desktopWarning, setDesktopWarning] = useState(false);
    const toggleSound = async () => {
        const next = !soundEnabled;
        changeSoundEnabled(next);
        setSoundWarning(false);
        if (next && !(await playActivitySound())) setSoundWarning(true);
    };

    const toggleDesktop = async () => {
        const result = await changeDesktopEnabled(!desktopEnabled);
        setDesktopWarning(!result);
    };

    useEffect(() => { setOpen(false); }, [location.pathname]);
    const filteredNotices = filter === 'unread' ? notifications.filter((item) => !item.read) : notifications;
    const shownNotices = filteredNotices.slice(0, visibleCount);
    useEffect(() => {
        if (!open || !canView) return undefined;
        panelRef.current?.focus();
        const close = (event) => {
            if (event.key === 'Escape') {
                if (wrapperRef.current?.contains(document.activeElement)) {
                    event.preventDefault();
                    triggerRef.current?.focus();
                }
                setOpen(false);
            } else if (event.type === 'pointerdown' && !wrapperRef.current?.contains(event.target)) {
                setOpen(false);
            }
        };
        document.addEventListener('keydown', close);
        document.addEventListener('pointerdown', close);
        return () => {
            document.removeEventListener('keydown', close);
            document.removeEventListener('pointerdown', close);
        };
    }, [open, canView]);

    if (!canView) return null;

    return (
        <div ref={wrapperRef} className="relative">
            <button
                type="button"
                ref={triggerRef}
                aria-controls={open ? panelId : undefined}
                className="relative flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--cjm-border)] bg-[var(--cjm-surface)] text-[var(--cjm-text)] transition hover:border-[var(--cjm-primary-border)] hover:bg-[var(--cjm-surface-muted)]"
                aria-label={`${t('Actividad de stock')}${unreadCount ? `, ${unreadCount} ${t('avisos sin leer')}` : ''}`}
                title={t('Actividad de stock')}
                aria-expanded={open}
                aria-haspopup="dialog"
                onClick={() => setOpen((value) => !value)}
            >
                <Bell size={19} aria-hidden="true" />
                {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-extrabold text-white" aria-hidden="true">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </button>
            {open && (
                <section id={panelId} ref={panelRef} tabIndex={-1} className="cjm-stock-activity-panel absolute right-0 top-14 z-[80] w-[min(26rem,calc(100vw-1.25rem))] overflow-y-auto rounded-2xl border border-[var(--cjm-border)] bg-[var(--cjm-surface)] shadow-2xl" role="dialog" aria-label={t('Actividad de stock')}>
                    <div className="flex items-start justify-between gap-3 border-b border-[var(--cjm-border)] px-4 py-4">
                        <div>
                            <p className="font-semibold app-text">{t('Actividad de stock')}</p>
                            <p className="cjm-muted mt-0.5 text-xs">{t(receiptMode ? 'Historial de entradas detectadas · todos los días' : 'Cambios registrados en este navegador')}</p>
                        </div>
                        {unreadCount > 0 && (
                            <button type="button" onClick={markAllRead} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--cjm-primary-deep)] hover:underline">
                                <CheckCheck size={15} /> {t('Leídos')}
                            </button>
                        )}
                    </div>
                    <div className="border-b border-[var(--cjm-border)] px-4 py-3">
                        <button
                            type="button"
                            onClick={toggleSound}
                            aria-pressed={soundEnabled}
                            className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-[var(--cjm-surface-muted)]"
                        >
                            <span className="flex items-center gap-2 text-sm font-medium app-text">
                                {soundEnabled ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
                                {t('Sonido de avisos')}
                            </span>
                            <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${soundEnabled ? 'bg-[var(--cjm-primary-soft)] text-[var(--cjm-primary-deep)]' : 'bg-[var(--cjm-surface-muted)] cjm-muted'}`}>
                                {t(soundEnabled ? 'Activado' : 'Desactivado')}
                            </span>
                        </button>
                        <p className="cjm-muted px-2 text-[11px] leading-4">{t('Avisa mientras la aplicación permanece abierta, aunque estés en otro módulo.')}</p>
                        {soundWarning && <p className="px-2 pt-1 text-xs text-amber-700" role="status">{t('Tu navegador ha bloqueado el audio. Interactúa con la pestaña y comprueba el volumen.')}</p>}
                        <button type="button" onClick={toggleDesktop} aria-pressed={desktopEnabled} className="mt-2 flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-[var(--cjm-surface-muted)]">
                            <span className="flex items-center gap-2 text-sm font-medium app-text"><MonitorSmartphone size={18} aria-hidden="true" /> {t('Avisos del navegador')}</span>
                            <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${desktopEnabled ? 'bg-[var(--cjm-primary-soft)] text-[var(--cjm-primary-deep)]' : 'bg-[var(--cjm-surface-muted)] cjm-muted'}`}>{t(desktopEnabled ? 'Activado' : 'Desactivado')}</span>
                        </button>
                        <p className="cjm-muted px-2 text-[11px] leading-4">{t('Actívalos para recibir avisos del sistema mientras trabajas en otra pestaña. Con el navegador cerrado no hay notificaciones push.')}</p>
                        {desktopWarning && <p className="px-2 pt-1 text-xs text-amber-700" role="status">{t('El navegador no ha autorizado las notificaciones. Revisa los permisos del sitio.')}</p>}
                    </div>
                    {error && <div className="flex items-center justify-between gap-2 border-b border-[var(--cjm-border)] px-4 py-2 text-xs text-amber-700" role="status"><span className="flex items-center gap-1"><AlertCircle size={14} /> {t('No se pudo actualizar Entradas; se conserva la última consulta correcta.')}</span><button type="button" onClick={() => refresh()} className="inline-flex items-center gap-1 font-semibold underline"><RefreshCw size={12} /> {t('Reintentar')}</button></div>}
                    {!error && lastUpdated && <p className="cjm-muted px-4 py-2 text-[11px]">{t('Última consulta')}: {lastUpdated.toLocaleTimeString(getActiveLocale(), { hour: '2-digit', minute: '2-digit' })}</p>}
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--cjm-border)] px-4 py-2">
                        <div className="flex gap-1" role="group" aria-label={t('Filtrar avisos de entradas')}>
                            <button type="button" aria-pressed={filter === 'all'} onClick={() => { setFilter('all'); setVisibleCount(20); }} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${filter === 'all' ? 'bg-[var(--cjm-primary-soft)] text-[var(--cjm-primary-deep)]' : 'cjm-muted'}`}>{t('Todos')} ({notifications.length})</button>
                            <button type="button" aria-pressed={filter === 'unread'} onClick={() => { setFilter('unread'); setVisibleCount(20); }} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${filter === 'unread' ? 'bg-[var(--cjm-primary-soft)] text-[var(--cjm-primary-deep)]' : 'cjm-muted'}`}>{t('Pendientes')} ({unreadCount})</button>
                        </div>
                        <span className="cjm-muted text-[10px]">{t('Historial en este navegador')}</span>
                    </div>
                    <div className="max-h-96 overflow-y-auto">
                        {filteredNotices.length === 0 ? (
                            <div className="px-5 py-9 text-center">
                                <PackageSearch className="mx-auto text-[var(--cjm-muted)]" size={29} />
                                <p className="mt-3 text-sm font-medium app-text">{t(filter === 'unread' ? 'No hay avisos pendientes' : 'Sin cambios detectados')}</p>
                                <p className="cjm-muted mt-1 text-xs leading-5">{t(filter === 'unread' ? 'Todos los avisos están revisados.' : 'La primera consulta establece el punto de partida. Los nuevos avisos se conservarán entre días.')}</p>
                            </div>
                        ) : shownNotices.map((item) => (
                            <Link
                                key={item.id}
                                to={`/entradas?fecha=${encodeURIComponent(item.date)}&buscar=${encodeURIComponent(item.codprodu)}`}
                                onClick={() => { markRead(item.id); setOpen(false); }}
                                className={`block border-b border-[var(--cjm-border)] px-4 py-3 transition hover:bg-[var(--cjm-surface-muted)] ${item.read ? '' : 'bg-[var(--cjm-primary-soft)]'}`}
                            >
                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-sm font-semibold app-text">{item.codprodu}</span>
                                    {!item.read && <span className="h-2 w-2 rounded-full bg-[var(--cjm-primary)]" aria-label={t('No leído')} />}
                                </div>
                                <p className="cjm-muted mt-0.5 truncate text-xs">{item.desprodu}</p>
                                <p className="mt-1 text-xs text-[var(--cjm-primary-deep)]">{t(item.kind === 'receipt' ? 'Albarán de compra detectado' : item.kind === 'new-reference' ? 'Referencia detectada' : 'Cantidad registrada aumentada')} · +{item.change.toLocaleString(getActiveLocale(), { maximumFractionDigits: 2 })}</p>
                                <p className="cjm-muted mt-1 text-[11px]">{item.date?.split('-').reverse().join('/')} {detectionTime(item.detectedAt) ? ptLabel("· Detectado a las {p0}", {p0: (detectionTime(item.detectedAt))}) : ''}</p>
                            </Link>
                        ))}
                    </div>
                    {filteredNotices.length > visibleCount && (
                        <button type="button" onClick={() => setVisibleCount((count) => count + 30)} className="w-full border-t border-[var(--cjm-border)] py-2 text-xs font-semibold text-[var(--cjm-primary-deep)] hover:bg-[var(--cjm-surface-muted)]">{t('Ver más')} ({filteredNotices.length - visibleCount})</button>
                    )}
                    <p className="cjm-muted border-t border-[var(--cjm-border)] px-4 py-2 text-[11px] leading-4">{t('Los avisos se conservan entre días en este navegador (hasta 2.000). Si se borran los datos del navegador, también se borra el historial local.')}</p>
                    <Link to="/entradas" onClick={() => { setOpen(false); }} className="flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-[var(--cjm-primary-deep)] hover:bg-[var(--cjm-surface-muted)]">
                        {t('Consultar movimientos')} <ArrowUpRight size={15} />
                    </Link>
                </section>
            )}
        </div>
    );
}
