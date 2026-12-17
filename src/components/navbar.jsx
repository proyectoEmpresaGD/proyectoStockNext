import TranslatedText from '../i18n/TranslatedText.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
    FaUsers,
    FaCog,
    FaRocket,
    FaBox,
    FaBookOpen,
    FaChevronDown,
    FaTimes,
    FaCubes,
    FaBalanceScale,
    FaTag,
    FaShoppingCart,
    FaMoneyBillWave,
    FaGlobeEurope,
    FaMapMarkedAlt,
    FaRegStickyNote,
    FaUser,
    FaCalendarCheck,
    FaRegCalendarAlt,
    FaUmbrellaBeach,
    FaClock,
    FaSearch
} from 'react-icons/fa';
import { useAuthContext } from '../Auth/AuthContext';
import { userCanAccessRoute } from '../utils/roleAccessConfig';
import useVacationModuleAccess from '../hooks/useVacationModuleAccess';
import { canAccessSgaPreview } from '../sga/sgaPreviewAccess.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { keepFocusInside } from '../utils/keyboardFocus.js';
import { searchMenuSections } from '../features/navigation/menuSearch.js';

// Evita "magic numbers": sidebar fijo 16rem = w-64 / pl-64
export const SIDEBAR_WIDTH_CLASS = 'md:pl-64';
export const SIDEBAR_TOP_OFFSET_CLASS = 'top-20';

function Sidebar({ sidebarOpen, closeSidebar }) {
    const [dropdownOpen, setDropdownOpen] = useState('');
    const [subDropdownOpen, setSubDropdownOpen] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const navigationRef = useRef(null);
    const searchRef = useRef(null);
    const latestCloseSidebar = useRef(closeSidebar);
    latestCloseSidebar.current = closeSidebar;
    const { user } = useAuthContext();
    const { t } = useLanguage();
    const location = useLocation();
    const { canAccess: canAccessVacations } = useVacationModuleAccess();
    const toggleDropdown = (section) => {
        setDropdownOpen((prev) => (prev === section ? '' : section));
        setSubDropdownOpen('');
    };

    const toggleSubDropdown = (key) => {
        setSubDropdownOpen((prev) => (prev === key ? '' : key));
    };

    const roleMatchesStaticRoles = (role, allowedRoles) => {
        if (!Array.isArray(allowedRoles)) return true;

        const normalizedRoles = allowedRoles.map((item) => String(item || '').trim().toLowerCase());
        if (normalizedRoles.includes(role)) return true;

        // Compras hereda todas las opciones visibles para Almacén.
        return role === 'compras' && normalizedRoles.includes('almacen');
    };

    const filterLinksByRole = (links) => {
        const role = String(user?.role || '').trim().toLowerCase();
        return links.filter((link) => {
            if (link.external) return true;
            if (!role) return false;
            if (link.requiresVacationAccess && !canAccessVacations) return false;

            // Los elementos agrupadores (sin ruta propia) conservan la lógica visual
            // histórica. Para enlaces reales, la fuente de verdad es el acceso efectivo
            // calculado a partir del rol + excepciones individuales.
            if (typeof link.to !== 'string') {
                return roleMatchesStaticRoles(role, link.roles);
            }

            return userCanAccessRoute(role, link.to, user?.route_access);
        });
    };

    const sections = useMemo(
        () => [
            {
                label: 'Clientes',
                icon: <FaUsers className="mr-3 text-lg" />,
                dropdown: 'clientes',
                links: [
                    { to: '/clients', label: 'Clientes', icon: <FaUsers className="mr-3 text-lg" />, roles: ['admin', 'comercial', 'administracion', 'decoandyou', 'ventas'] },
                    { to: '/ferias', label: 'Ferias · Contactos y pedidos', icon: <FaShoppingCart className="mr-3 text-lg" />, roles: ['admin', 'comercial', 'administracion'] },
                    {
                        to: '/agenda',
                        label: 'Agenda comercial',
                        icon: <FaRegCalendarAlt className="mr-3 text-lg" />,
                        roles: ['admin', 'comercial', 'administracion'],
                    },
                    {
                        to: '/notas',
                        label: 'Notas y seguimientos',
                        icon: <FaRegStickyNote className="mr-3 text-lg" />,
                        roles: ['admin', 'comercial', 'administracion'],
                    }
                ]
            },
            {
                label: 'Contabilidad',
                icon: <FaMoneyBillWave className="mr-3 text-lg" />,
                dropdown: 'contabilidad',
                links: [
                    ...(String(user?.role || '').trim().toLowerCase() === 'admin' ? [{ to: '/gastos-pruebas', label: 'Gastos · Pruebas', icon: <FaMoneyBillWave className="mr-3 text-lg" /> }] : []),
                    { to: '/intrastat', label: 'Intrastat', icon: <FaMoneyBillWave className="mr-3 text-lg" />, roles: ['admin', 'administracion'] },
                ]
            },
            {
                label: 'Informes',
                icon: <FaMoneyBillWave className="mr-3 text-lg" />,
                dropdown: 'informes',
                links: [
                    { to: '/informes', label: 'Centro de informes', icon: <FaMoneyBillWave className="mr-3 text-lg" />, roles: ['admin', 'comercial'] }
                ]
            },
            {
                label: 'Analítica',
                icon: <FaGlobeEurope className="mr-3 text-lg" />,
                dropdown: 'mapa',
                links: [
                    { to: '/mapas-facturacion', label: 'Mapas de facturación', icon: <FaMapMarkedAlt className="mr-3 text-lg" />, roles: ['admin', 'administracion'] },
                    { to: '/analitica-facturacion', label: 'Facturación', icon: <FaMoneyBillWave className="mr-3 text-lg" />, roles: ['admin', 'administracion'] }
                ]
            },
            {
                label: 'Productos',
                icon: <FaCubes className="mr-3 text-lg" />,
                dropdown: 'productos',
                links: [
                    { to: '/stock', label: 'Stock', icon: <FaBox className="mr-3 text-lg" />, roles: ['admin', 'almacen', 'comercial', 'user', 'administracion', 'decoandyou'] },
                    { to: '/catalogos', label: 'Catálogos', icon: <FaBookOpen className="mr-3 text-lg" />, roles: ['admin', 'almacen', 'compras', 'comercial', 'ventas', 'user', 'administracion', 'decoandyou'] },
                    // Enlace de pruebas dentro de Productos, únicamente para admin.
                    ...(canAccessSgaPreview(user)
                        ? [{ to: '/sga', label: 'SGA · Pruebas', icon: <FaCubes className="mr-3 text-lg" />, roles: ['admin'] }]
                        : []),
                    { to: '/equivalencias', label: 'Equivalencias', icon: <FaBalanceScale className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                    { to: '/reservasTejido', label: 'Reservas', icon: <FaCalendarCheck className="mr-3 text-lg" />, roles: ['admin', 'almacen', 'ventas', 'administracion'] },
                    { to: '/fichaTecnica', label: 'Ficha técnica', icon: <FaBox className="mr-3 text-lg" />, roles: ['admin', 'almacen', 'user', 'administracion'] },
                    { to: '/stock-alerts', label: 'Compras y control de stock', icon: <FaShoppingCart className="mr-3 text-lg" />, roles: ['admin', 'compras'] },
                    {
                        to: '/etiquetas-lotes',
                        label: 'Etiquetas por lote',
                        icon: <FaTag className="mr-3 text-lg" />,
                        roles: ['admin', 'almacen']
                    },
                    {
                        to: '/etiquetas-producto',
                        label: 'Etiquetas producto',
                        icon: <FaTag className="mr-3 text-lg" />,
                        roles: ['admin', 'almacen']
                    },
                ]
            },
            {
                label: 'Ventas',
                icon: <FaShoppingCart className="mr-3 text-lg" />,
                dropdown: 'ventas',
                links: [
                    { to: '/entradas', label: 'Entradas', icon: <FaMoneyBillWave className="mr-3 text-lg" />, roles: ['admin', 'ventas'] },
                    { to: '/comprobacionExcel', label: 'Validación de presupuestos', icon: <FaMoneyBillWave className="mr-3 text-lg" />, roles: ['admin', 'ventas'] }
                ]
            },
            {
                label: 'Documentos',
                icon: <FaTag className="mr-3 text-lg" />,
                dropdown: 'documentos',
                roles: ['admin', 'almacen'],
                links: [
                    { label: 'Facturas', subheader: true, sublinks: [] },
                    {
                        label: 'Etiquetas Q&M',
                        subheader: true,
                        sublinks: [
                            { to: '/etiquetas', label: 'QUALITY', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/etiquetasMarke', label: 'Etiqueta Fotos', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/estiquetaSinQR', label: 'Etiqueta sin QR', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/EtiquetaPersonalizable', label: 'Etiqueta Personalizable', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/EtiquetaCameo', label: 'Etiqueta Cameo', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] }
                        ]
                    },
                    {
                        label: 'Etiquetas Libro 20 x 20',
                        subheader: true,
                        sublinks: [
                            { to: '/libro', label: 'LIBRO', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/libroNormativa', label: 'Libro Normativa', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            {
                                to: '/EtiquetaLibroIconos',
                                label: 'Libro Iconos',
                                icon: <FaTag className="mr-3 text-lg" />,
                                roles: ['admin', 'almacen']
                            },
                            {
                                to: '/EtiquetaLibroIconosCompleta',
                                label: 'Etiqueta contractalia completa',
                                icon: <FaTag className="mr-3 text-lg" />,
                                roles: ['admin', 'almacen']
                            },
                        ]
                    },
                    {
                        label: 'Etiquetas Libro 35 x 35',
                        subheader: true,
                        sublinks: [
                            { to: '/EtiquetasLibro35Tipo1', label: 'Tipo 1 (13cm)', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/etiquetas-contractalia', label: 'QUALITY Contractalia', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/EtiquetasLibro35Tipo2', label: 'Tipo 2 (20cm)', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/Libro35AnchoConImagen', label: 'LIBRO 35cm + IMAGEN', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/Libro45AnchoConImagen', label: 'LIBRO 45cm + IMAGEN', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] }
                        ]
                    },
                    {
                        label: 'Etiquetas Perchas',
                        subheader: true,
                        sublinks: [
                            { to: '/perchas', label: 'PERCHAS LISOS', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] },
                            { to: '/perchasEstampados', label: 'PERCHAS ESTAMPADOS', icon: <FaTag className="mr-3 text-lg" />, roles: ['admin', 'almacen'] }
                        ]
                    },
                ]
            },
            {
                label: 'Configuraciones',
                icon: <FaCog className="mr-3 text-lg" />,
                dropdown: 'configuraciones',
                links: [
                    { to: '/gestionusuarios', label: 'Gestión de usuarios', icon: <FaCog className="mr-3 text-lg" />, roles: ['admin'] },
                    { to: '/perfilusuario', label: 'Perfil de Usuario', icon: <FaUser className="mr-3 text-lg" />, roles: ['admin', 'comercial', 'almacen', 'ventas', 'user', 'administracion', 'rrhh'] }
                ]
            },
            {
                label: 'Recursos Humanos',
                icon: <FaUmbrellaBeach className="mr-3 text-lg" />,
                dropdown: 'rrhh',
                links: [
                    {
                        to: '/rrhh/jornada',
                        label: 'Registro de jornada',
                        icon: <FaClock className="mr-3 text-lg" />,
                        roles: ['admin', 'comercial', 'almacen', 'compras', 'ventas', 'user', 'rrhh', 'administracion', 'administrativo']
                    },
                    {
                        to: '/rrhh/vacaciones',
                        label: 'Vacaciones',
                        icon: <FaUmbrellaBeach className="mr-3 text-lg" />,
                        roles: ['admin', 'comercial', 'almacen', 'compras', 'ventas', 'user', 'rrhh', 'administracion', 'administrativo'],
                        requiresVacationAccess: true
                    }
                ]
            },
            {
                label: 'Aplicaciones',
                icon: <FaRocket className="mr-3 text-lg" />,
                dropdown: 'aplicaciones',
                links: [{ to: 'https://www.cjmw.eu/#/', label: 'Página Web', external: true }]
            }
        ],
        [user, canAccessVacations]
    );

    const accessibleSections = user?.role ? sections.map((section) => ({
        ...section,
        links: filterLinksByRole(section.links || []).map((group) => {
            if (!group.subheader) return group;
            const sublinks = filterLinksByRole(Array.isArray(group.sublinks) ? group.sublinks : []);
            return sublinks.length ? { ...group, sublinks } : null;
        }).filter(Boolean),
    })) : [];
    const visibleSections = searchMenuSections(accessibleSections, searchTerm, t);
    const searching = Boolean(searchTerm.trim());
    const clearSearch = () => {
        setSearchTerm('');
        searchRef.current?.focus();
    };
    const followLink = () => {
        setSearchTerm('');
        closeSidebar();
    };
    useEffect(() => { setSearchTerm(''); }, [user?.id]);

    // Al navegar, mantener desplegado el grupo que contiene la ruta actual.
    // No se altera el filtrado de permisos ni se fuerza la apertura de otros módulos.
    useEffect(() => {
        const active = sections.find((section) => section.links?.some((link) =>
            link.to === location.pathname || link.sublinks?.some((sublink) => sublink.to === location.pathname)
        ));
        if (active) {
            setDropdownOpen(active.dropdown);
            const group = active.links?.find((link) =>
                link.sublinks?.some((sublink) => sublink.to === location.pathname)
            );
            if (group) setSubDropdownOpen(`documentos-${group.label}`);
        }
    }, [location.pathname, sections]);

    // Menú móvil: foco inicial, Tab dentro del panel, Escape y retorno al botón
    // de apertura. En escritorio se mantiene la navegación normal del documento.
    useEffect(() => {
        if (!sidebarOpen || !window.matchMedia('(max-width: 767px)').matches) return undefined;
        const media = window.matchMedia('(max-width: 767px)');
        const opener = document.activeElement;
        const onResize = (event) => { if (!event.matches) latestCloseSidebar.current(); };
        media.addEventListener('change', onResize);
        const nav = navigationRef.current;
        nav?.querySelector('[data-cjm-menu-close]')?.focus();
        const onKeyDown = (event) => {
            if (!window.matchMedia('(max-width: 767px)').matches) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                latestCloseSidebar.current();
            } else if (event.key === 'Tab') {
                keepFocusInside(event, nav);
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            media.removeEventListener('change', onResize);
            if (opener?.isConnected && media.matches) opener.focus();
        };
    }, [sidebarOpen]);

    const username = String(user?.username || 'Usuario').trim();
    const displayRole = String(user?.role || 'usuario')
        .trim()
        .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());

    return (
        <>
            {/* Overlay móvil */}
            <button
                type="button"
                aria-label={t('Cerrar menú lateral')}
                tabIndex={-1}
                className={`fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] ${sidebarOpen ? 'block' : 'hidden'} md:hidden`}
                onClick={closeSidebar}
            />

            <nav
                id="cjm-primary-navigation"
                ref={navigationRef}
                aria-label={t('Navegación principal')}
                className={[
                    'fixed',
                    SIDEBAR_TOP_OFFSET_CLASS,
                    'cjm-sidebar bottom-0 left-0 z-50 w-[88vw] max-w-[320px] border-r shadow-[18px_0_45px_-34px_rgba(15,23,42,0.55)] backdrop-blur-xl md:w-64',
                    'transform transition-transform duration-300 flex flex-col',
                    sidebarOpen ? 'translate-x-0 visible' : '-translate-x-full invisible md:visible',
                    'md:translate-x-0'
                ].join(' ')}
            >
                <button
                    type="button"
                    onClick={closeSidebar}
                    data-cjm-menu-close
                    className="cjm-icon-button absolute right-4 top-4 rounded-xl p-2 md:hidden"
                    aria-label={t('Cerrar sidebar')}
                >
                    <FaTimes />
                </button>

                <div className="cjm-nav-heading shrink-0 border-b px-4 pb-3 pt-4">
                    <div className="mb-3 pr-10 md:pr-0">
                        <p className="cjm-kicker">{t('Navegación')}</p>
                        <p className="cjm-muted mt-1 text-xs">{t('Acceso rápido a los módulos')}</p>
                    </div>
                    <div className="cjm-nav-search relative">
                    <label className="relative block">
                        <span className="sr-only">{t('Buscar en el menú')}</span>
                        <FaSearch className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400" />
                        <input
                            type="search"
                            ref={searchRef}
                            placeholder={t('Buscar módulo...')}
                            className="cjm-input rounded-xl py-2.5 pl-10 pr-12 text-sm"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </label>
                    {searchTerm && <button type="button" className="cjm-nav-clear" onClick={clearSearch} aria-label={t('Limpiar búsqueda del menú')}><FaTimes aria-hidden="true" /></button>}
                    </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto pb-10">
                    <ul className="cjm-nav-list mt-2 space-y-1 px-3">
                        {visibleSections.map((section) => {
                            const visibleLinks = section.links;
                            const expanded = dropdownOpen === section.dropdown || Boolean(searchTerm.trim());
                            return (
                                <li key={section.dropdown}>
                                    <button
                                        type="button"
                                        onClick={() => toggleDropdown(section.dropdown)}
                                        disabled={searching}
                                        aria-expanded={expanded}
                                        aria-controls={`cjm-nav-panel-${section.dropdown}`}
                                        className={`cjm-nav-section flex w-full cursor-pointer items-center rounded-xl px-3.5 py-3 text-left text-sm font-medium transition-all duration-200 sm:px-4 ${expanded ? 'cjm-nav-section-open' : ''}`}
                                    >
                                        {section.icon}
                                        <span>{t(section.label)}</span>
                                        <FaChevronDown
                                            aria-hidden="true"
                                            className={`ml-auto transition-transform duration-200 ${expanded ? 'rotate-180' : ''
                                                }`}
                                        />
                                    </button>

                                    {expanded && (
                                        <ul id={`cjm-nav-panel-${section.dropdown}`} className="cjm-nav-sublist mt-1 space-y-1 pb-3 pl-3 pr-1">
                                            {section.dropdown === 'documentos' ? (
                                                visibleLinks.map((group) => {
                                                    const key = `documentos-${group.label}`;
                                                    const subPanelOpen = subDropdownOpen === key || Boolean(searchTerm.trim());
                                                    const sublinks = group.sublinks || [];

                                                    return (
                                                        <li key={key}>
                                                            <button
                                                                type="button"
                                                                onClick={() => toggleSubDropdown(key)}
                                                                disabled={searching}
                                                                aria-expanded={subDropdownOpen === key || Boolean(searchTerm.trim())}
                                                                aria-controls={`cjm-doc-panel-${key}`}
                                                                className="cjm-nav-section flex w-full cursor-pointer select-none items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide"
                                                            >
                                                                <span>{t(group.label)}</span>
                                                                <FaChevronDown
                                                                    aria-hidden="true"
                                                                    className={`transition-transform duration-200 ${subDropdownOpen === key || searchTerm.trim() ? 'rotate-180' : ''
                                                                        }`}
                                                                />
                                                            </button>

                                                            <div
                                                                id={`cjm-doc-panel-${key}`}
                                                                hidden={!subPanelOpen}
                                                                className="cjm-nav-document-panel pl-3 mt-1 pr-1 pb-2"
                                                            >
                                                                <ul className="space-y-2">
                                                                    {sublinks.length > 0 ? (
                                                                        sublinks.map((sublink, subIdx) => (
                                                                            <li key={subIdx}>
                                                                                <NavLink
                                                                                    to={sublink.to}
                                                                                    className={({ isActive }) =>
                                                                                        `flex items-center rounded-xl px-3.5 py-3 text-sm sm:px-4 ${isActive
                                                                                            ? 'cjm-nav-link-active'
                                                                                            : 'cjm-nav-link'
                                                                                        } duration-200`
                                                                                    }
                                                                                    onClick={followLink}
                                                                                >
                                                                                    {sublink.icon}
                                                                                    {t(sublink.label)}
                                                                                </NavLink>
                                                                            </li>
                                                                        ))
                                                                    ) : (
                                                                        <li className="text-gray-600 italic"><TranslatedText>Sin enlaces disponibles.</TranslatedText></li>
                                                                    )}
                                                                </ul>
                                                            </div>
                                                        </li>
                                                    );
                                                })
                                            ) : (
                                                visibleLinks.map((link, idx) => (
                                                    <li key={idx}>
                                                        {link.external ? (
                                                            <a
                                                                href={link.to}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="cjm-nav-link flex items-center rounded-xl px-3.5 py-3 text-sm transition-all duration-200 sm:px-4"
                                                                onClick={followLink}
                                                            >
                                                                {link.icon}
                                                                {t(link.label)}
                                                            </a>
                                                        ) : (
                                                            <NavLink
                                                                to={link.to}
                                                                className={({ isActive }) =>
                                                                    `flex items-center rounded-xl px-3.5 py-3 text-sm sm:px-4 ${isActive
                                                                        ? 'cjm-nav-link-active'
                                                                        : 'cjm-nav-link'
                                                                    } duration-200`
                                                                }
                                                                onClick={followLink}
                                                            >
                                                                {link.icon}
                                                                {t(link.label)}
                                                            </NavLink>
                                                        )}
                                                    </li>
                                                ))
                                            )}
                                        </ul>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                    {searching && visibleSections.length === 0 && (
                        <p className="cjm-muted px-5 py-4 text-sm" role="status">
                            <TranslatedText>No hay módulos que coincidan con la búsqueda.</TranslatedText>
                        </p>
                    )}
                </div>

                <div className="cjm-sidebar-footer m-3 mt-0 flex shrink-0 items-center gap-3 rounded-2xl border p-3">
                    <span className="cjm-icon-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold">
                        {username.charAt(0).toUpperCase() || 'U'}
                    </span>
                    <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-800">{username}</span>
                        <span className="cjm-muted block truncate text-xs">{displayRole}</span>
                    </span>
                </div>
            </nav>
        </>
    );
}

export default Sidebar;
