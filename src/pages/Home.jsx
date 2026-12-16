import { usePortugueseLabel as useUiPortuguese } from "../i18n/LanguageContext.jsx";
import TranslatedText from '../i18n/TranslatedText.jsx';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
    AiOutlineArrowRight,
    AiOutlineFile,
    AiOutlineAppstore,
    AiOutlineStock,
    AiOutlineInbox,
    AiOutlineTeam,
    AiOutlineUser,
    AiOutlineCalendar,
} from 'react-icons/ai';
import { useAuthContext } from '../Auth/AuthContext.jsx';
import { userCanAccessRoute } from '../utils/roleAccessConfig.js';
import { canAccessSgaPreview } from '../sga/sgaPreviewAccess.js';
import useVacationModuleAccess from '../hooks/useVacationModuleAccess.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useHomeIndicators } from '../hooks/useHomeIndicators.js';

function Home() {
    const uiPt = useUiPortuguese();
    const { language, t } = useLanguage();
    const { token, user } = useAuthContext();
    const { canAccess: canAccessVacations } = useVacationModuleAccess();
    const rolesWithoutKpis = ['comercial', 'decoandyou'];
    const shouldHideKpis = rolesWithoutKpis.includes(
        String(user?.role || '').trim().toLowerCase()
    );

    const { values, isLoading, hasError, retry } = useHomeIndicators({ token, enabled: !shouldHideKpis });

    const username = String(user?.username || 'equipo').trim();
    const displayName = username
        ? username
            .toLowerCase()
            .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase())
        : 'Equipo';

    const currentDate = useMemo(
        () => new Intl.DateTimeFormat(language === 'pt' ? 'pt-PT' : language === 'en' ? 'en-GB' : 'es-ES', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
        }).format(new Date()),
        [language]
    );

    const shortcutCards = [
        ...(userCanAccessRoute(user?.role, '/clients', user?.route_access)
            ? [{
                title: t('Clientes'),
                eyebrow: t('Área comercial'),
                description: t('Consulta clientes, historial, contactos y seguimiento desde un único lugar.'),
                to: '/clients',
                icon: <AiOutlineUser size={27} />,
            }]
            : []),
        ...(userCanAccessRoute(user?.role, '/stock', user?.route_access)
            ? [{
                title: t('Stock'),
                eyebrow: t('Área de almacén'),
                description: t('Revisa disponibilidad, lotes, reservas y movimientos de inventario.'),
                to: '/stock',
                icon: <AiOutlineStock size={27} />,
            }]
            : []),
        ...[
            { to: '/ferias', title: 'Ferias · Contactos y pedidos', eyebrow: 'Área comercial', description: 'Registra contactos y pedidos de feria.', icon: <AiOutlineTeam size={27} /> },
            { to: '/agenda', title: 'Agenda comercial', eyebrow: 'Área comercial', description: 'Consulta visitas y seguimientos comerciales.', icon: <AiOutlineCalendar size={27} /> },
            { to: '/reservasTejido', title: 'Reservas', eyebrow: 'Área de almacén', description: 'Consulta y gestiona reservas de tejido.', icon: <AiOutlineInbox size={27} /> },
            { to: '/informes', title: 'Centro de informes', eyebrow: 'Gestión interna', description: 'Consulta los informes disponibles.', icon: <AiOutlineFile size={27} /> },
        ].filter(card => userCanAccessRoute(user?.role, card.to, user?.route_access))
            .map(card => ({ ...card, title: t(card.title), eyebrow: t(card.eyebrow), description: t(card.description) })),
        // Mientras CDI TEST no esté validado, el SGA solo admite administradores.
        // No ofrecer a Almacén un acceso que la propia pantalla rechazaría.
        ...(canAccessSgaPreview(user)
            ? [{
                title: t('SGA · Pruebas'),
                eyebrow: t('Pedidos y albaranes de ensayo'),
                description: t('Preparar pedidos, validar lotes y comprobar albaranes desde el puesto de almacén.'),
                to: '/sga',
                icon: <AiOutlineInbox size={27} />,
            }]
            : []),
        {
            title: t('Operaciones'),
            eyebrow: t('Gestión interna'),
            description: t('Accede desde el menú a pedidos, documentos, etiquetas y utilidades.'),
            icon: <AiOutlineFile size={27} />,
        },
        ...(userCanAccessRoute(user?.role, '/rrhh/vacaciones', user?.route_access) && canAccessVacations
            ? [{
                title: t('Vacaciones'),
                eyebrow: ['admin', 'rrhh'].includes(String(user?.role || '').toLowerCase()) ? t('Recursos Humanos') : t('Mi calendario'),
                description: ['admin', 'rrhh'].includes(String(user?.role || '').toLowerCase())
                    ? t('Gestiona solicitudes, calendario, bloqueos y límites de ocupación.')
                    : t('Consulta tu saldo y solicita vacaciones directamente desde el calendario.'),
                to: '/rrhh/vacaciones',
                icon: <AiOutlineCalendar size={27} />,
            }]
            : []),
    ];

    const kpis = [
        {
            label: t('Clientes'),
            value: values.clients,
            helper: t('Registros disponibles'),
            icon: <AiOutlineTeam size={22} />,
        },
        {
            label: t('Productos'),
            value: values.products,
            helper: t('Referencias gestionadas'),
            icon: <AiOutlineAppstore size={22} />,
        },
        {
            label: t('Stock total'),
            value: values.stock,
            helper: t('Unidades en inventario'),
            icon: <AiOutlineStock size={22} />,
        },
        {
            label: t('Pedidos'),
            value: values.orders,
            helper: t('Pedidos únicos'),
            icon: <AiOutlineFile size={22} />,
        },
    ];

    return (
        <div className="cjm-page cjm-home-page">
            <div className="mx-auto w-full max-w-7xl space-y-5 sm:space-y-6">
                <section className="cjm-panel cjm-hero cjm-home-hero rounded-3xl px-5 py-5 sm:px-7 sm:py-6">
                    <div className="relative z-10 grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
                        <div>
                            <div className="cjm-brand-chip px-3 py-1.5 text-xs font-semibold">
                                <span className="cjm-brand-dot" />
                                <TranslatedText>Sesión activa</TranslatedText>
                            </div>
                            <p className="cjm-kicker mt-3">{t('CJM Group · Panel operativo')}</p>
                            <h1 className="cjm-home-title app-text mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
                                {t('Bienvenido, {name}', { name: displayName })}
                            </h1>
                            <p className="cjm-muted mt-2 max-w-2xl text-sm leading-7 sm:text-base">
                                {t('Un punto central para gestionar clientes, productos, inventario y procesos internos con una visión clara y ordenada.')}
                            </p>
                        </div>

                        <div className="cjm-home-date rounded-2xl border px-4 py-3 lg:min-w-64">
                            <p className="cjm-muted text-xs font-semibold uppercase tracking-[0.16em]">
                                <TranslatedText>Fecha de trabajo</TranslatedText>
                            </p>
                            <p className="app-text mt-1 text-sm font-medium capitalize">{currentDate}</p>
                        </div>
                    </div>
                </section>

                {!shouldHideKpis && (
                    <section aria-labelledby="home-indicators-heading" className="cjm-panel cjm-home-kpis rounded-2xl p-4 sm:p-5 lg:p-7" aria-busy={isLoading}>
                        <div className="mb-5 flex items-center justify-between gap-4">
                            <div>
                                <p className="cjm-kicker">{t('Resumen general')}</p>
                                <h2 id="home-indicators-heading" className="app-text mt-1 text-xl font-semibold tracking-tight">
                                    <TranslatedText>Indicadores de la aplicación</TranslatedText>
                                </h2>
                            </div>
                            {token && !isLoading && !hasError && <span className="cjm-brand-chip hidden px-3 py-1.5 text-xs font-medium sm:inline-flex">
                                <TranslatedText>Datos actuales</TranslatedText>
                            </span>}
                        </div>

                        {isLoading && <p className="cjm-muted mb-3 text-sm">{t('Cargando indicadores…')}</p>}
                        {hasError && (
                            <div role="status" className="cjm-muted mb-4 flex flex-wrap items-center gap-3 text-sm">
                                <span>{t('Algunos indicadores no están disponibles.')}</span>
                                <button type="button" className="cjm-ghost-button" onClick={retry}>{t('Reintentar')}</button>
                            </div>
                        )}

                        <div className="cjm-home-kpi-grid">
                            {kpis.map((kpi) => (
                                <article key={kpi.label} className="cjm-card cjm-home-kpi rounded-2xl p-4 sm:p-5">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="cjm-muted text-xs font-semibold uppercase tracking-[0.14em]">
                                                {uiPt(kpi.label)}
                                            </p>
                                            <p className="app-text mt-2 text-3xl font-semibold tracking-tight tabular-nums">
                                                {isLoading ? '···' : (kpi.value ?? '—')}
                                            </p>
                                        </div>
                                        <span aria-hidden="true" className="cjm-icon-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                                            {kpi.icon}
                                        </span>
                                    </div>
                                    <p className="cjm-muted mt-3 text-sm">{kpi.helper}</p>
                                </article>
                            ))}
                        </div>
                    </section>
                )}

                <section aria-labelledby="home-shortcuts-heading">
                    <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
                        <div>
                            <p className="cjm-kicker">{t('Accesos principales')}</p>
                            <h2 id="home-shortcuts-heading" className="app-text mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                                <TranslatedText>Continúa tu trabajo</TranslatedText>
                            </h2>
                        </div>
                        <p className="cjm-muted text-sm">{t('Los módulos disponibles dependen de tu perfil.')}</p>
                    </div>

                    <div className="cjm-home-shortcut-grid">
                        {shortcutCards.map((card) => {
                            const cardContent = (
                                <>
                                    <div className="flex items-start justify-between gap-3">
                                        <div aria-hidden="true" className="cjm-icon-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
                                            {card.icon}
                                        </div>
                                        {card.to && (
                                            <AiOutlineArrowRight aria-hidden="true" className="cjm-home-shortcut-arrow mt-1 text-xl transition-transform duration-200 group-hover:translate-x-1" />
                                        )}
                                    </div>
                                    <p className="cjm-kicker mt-3 text-[10px]">{card.eyebrow}</p>
                                    <h3 className="app-text mt-1.5 text-lg font-semibold">{uiPt(card.title)}</h3>
                                    <p className="cjm-muted mt-2 text-sm leading-6">{uiPt(card.description)}</p>
                                </>
                            );

                            if (card.to) {
                                return (
                                    <Link
                                        key={card.to || card.title}
                                        to={card.to}
                                        className="cjm-card cjm-card-interactive cjm-home-shortcut group rounded-2xl p-4 sm:p-5"
                                    >
                                        {cardContent}
                                    </Link>
                                );
                            }

                            return (
                                <div key={card.to || card.title} className="cjm-card cjm-home-shortcut cjm-home-shortcut--informational rounded-2xl p-4 sm:p-5">
                                    {cardContent}
                                </div>
                            );
                        })}
                    </div>
                </section>
            </div>
        </div>
    );
}

export default Home;
