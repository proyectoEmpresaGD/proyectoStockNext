import Novedades from '../features/novedades/Novedades.jsx';
import BrandMark from './BrandMark.jsx';
import TranslatedText from '../i18n/TranslatedText.jsx';
import StockActivityBell from '../features/entradas/StockActivityBell.jsx';
import { FaBars, FaSignOutAlt } from 'react-icons/fa';
import { Link } from 'react-router-dom';
import { useAuthContext } from '../Auth/AuthContext';
import { useLanguage } from '../i18n/LanguageContext.jsx';

const formatRole = (role) => {
    const normalized = String(role || '').trim().toLowerCase();
    const labels = {
        admin: 'Administrador',
        administracion: 'Administración',
        administrativo: 'Administración',
        almacen: 'Almacén',
        compras: 'Compras',
        comercial: 'Comercial',
        ventas: 'Ventas',
        rrhh: 'Recursos Humanos',
        user: 'Usuario',
        decoandyou: 'Deco & You',
    };

    return labels[normalized] || role || 'Usuario';
};

function Header({ toggleSidebar, sidebarOpen = false }) {
    const { logout, user } = useAuthContext();
    const { t } = useLanguage();
    const username = String(user?.username || 'Usuario').trim();
    const initial = username.charAt(0).toUpperCase() || 'U';

    return (
        <header className="cjm-header fixed left-0 top-0 z-50 flex h-20 w-full items-center justify-between border-b px-3 backdrop-blur-xl sm:px-4 md:px-7">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <button
                    type="button"
                    onClick={toggleSidebar}
                    aria-expanded={sidebarOpen}
                    aria-controls="cjm-primary-navigation"
                    className="cjm-icon-button cjm-header-menu-button rounded-xl p-2.5 md:hidden"
                    aria-label={t(sidebarOpen ? 'Cerrar menú lateral' : 'Abrir menú lateral')}
                >
                    <FaBars />
                </button>

                <Link to="/" className="cjm-header-brand group flex min-w-0 items-center gap-3" aria-label={t('Ir al inicio')}>
                    <BrandMark className="h-10 w-10 transition-opacity group-hover:opacity-75 sm:h-11 sm:w-11" />
                    <span className="hidden h-8 w-px bg-slate-200 sm:block" aria-hidden="true" />
                    <span className="hidden min-w-0 sm:block">
                        <span className="block truncate text-sm font-semibold tracking-tight text-slate-800">
                            Stock &amp; Operations
                        </span>
                        <span className="cjm-muted block truncate text-[11px] tracking-wide">
                            <TranslatedText>Gestión interna</TranslatedText>
                        </span>
                    </span>
                </Link>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
                <Novedades account={user?.id ?? username} />
                <StockActivityBell />
                <Link
                    to="/perfilusuario"
                    className="cjm-header-profile flex min-h-11 items-center gap-2.5 rounded-2xl border border-transparent px-1.5 py-1.5 transition-colors hover:border-slate-200 hover:bg-slate-50 sm:px-2.5"
                    aria-label={`${t('Perfil de Usuario')}: ${username}`}
                >
                    <span className="cjm-icon-tile flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold">
                        {initial}
                    </span>
                    <span className="hidden min-w-0 text-left sm:block">
                        <span className="block max-w-36 truncate text-sm font-semibold text-slate-800">
                            {username}
                        </span>
                        <span className="cjm-muted block max-w-36 truncate text-xs">
                            {t(formatRole(user?.role))}
                        </span>
                    </span>
                </Link>

                <button
                    type="button"
                    onClick={logout}
                    className="cjm-header-logout group flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-2.5 text-sm font-medium transition-colors sm:px-3.5"
                    aria-label={t('Cerrar sesión')}
                    title={t('Cerrar sesión')}
                >
                    <FaSignOutAlt />
                    <span className="hidden lg:inline">{t('Salir')}</span>
                </button>
            </div>
        </header>
    );
}

export default Header;
