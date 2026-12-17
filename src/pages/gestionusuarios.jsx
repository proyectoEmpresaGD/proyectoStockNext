import { usePortugueseLabel as useUiPortuguese } from "../i18n/LanguageContext.jsx";
import { usePortugueseLabel } from '../i18n/LanguageContext.jsx';
import LocalizedElement from '../i18n/LocalizedElement.jsx';
import TranslatedText from '../i18n/TranslatedText.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { translateCurrent } from '../i18n/translations.js';
import { FaEdit, FaKey, FaPlus, FaTimes, FaTrash } from 'react-icons/fa';
import { FiBriefcase, FiMail, FiSearch, FiUsers } from 'react-icons/fi';
import { generatePassword } from '../utils/generatePassword';
import { keepFocusInside } from '../utils/keyboardFocus.js';
import { QueryError } from '../common/QueryState.jsx';
import PageShell from '../common/PageShell.jsx';
import PageHeader from '../common/PageHeader.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import InlineSpinner from '../components/common/InlineSpinner.jsx';
import { AVAILABLE_ROUTES, normalizeRouteAccessMap, userCanAccessRoute } from '../utils/roleAccessConfig.js';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

const INITIAL_USER_FORM = {
    username: '',
    password: '',
    role: 'user',
    nombre: '',
    apellido1: '',
    apellido2: '',
    dni: '',
    tipo_jornada: 'intensiva',
    email: '',
    departamento: '',
    dias_vacaciones_anuales: '',
    codrepre: '',
    codrepres: '',
    imagenperfil: null,
};

const PASSWORD_LENGTH = 12;

const roles = [
    'admin',
    'comercial',
    'decoandyou',
    'almacen',
    'compras',
    'ventas',
    'user',
    'rrhh',
    'administracion',
    'administrativo',
];

const jornadas = ['intensiva', 'partida', 'reducida'];


const normalizeRouteKey = (path) => {
    const raw = String(path || '').split('?')[0].split('#')[0].trim();
    const normalized = raw.length > 1 && raw.endsWith('/') ? raw.slice(0, -1) : raw;
    return (normalized || '/').toLowerCase();
};

const routeGroupLabel = (path) => {
    const normalized = normalizeRouteKey(path);

    if (['/clients', '/clients/series-h-hh', '/agenda', '/notas'].includes(normalized)) return 'Clientes y comercial';
    if (['/stock', '/equivalencias', '/stock-alerts', '/fichatecnica', '/reservastejido'].includes(normalized)) return 'Productos y almacén';
    if (['/entradas', '/comprobacionexcel', '/mapas-facturacion', '/mapa-clientes', '/mapa-españa', '/analitica-facturacion', '/intrastat'].includes(normalized)) {
        return 'Ventas, contabilidad y analítica';
    }
    if (normalized.startsWith('/rrhh/') || normalized === '/fichar') return 'Recursos humanos';
    if (normalized === '/' || normalized === '/gestionusuarios' || normalized === '/perfilusuario') return 'General y administración';
    return 'Documentos y etiquetas';
};

const getExactRouteAccessMode = (routeAccess, path) => {
    const normalizedAccess = normalizeRouteAccessMap(routeAccess);
    return normalizedAccess[normalizeRouteKey(path)] || 'inherit';
};

const customRouteAccessCount = (routeAccess) => Object.keys(normalizeRouteAccessMap(routeAccess)).length;

const updateRouteAccessMode = (routeAccess, path, mode) => {
    const normalizedPath = normalizeRouteKey(path);
    const next = { ...normalizeRouteAccessMap(routeAccess) };
    delete next[normalizedPath];

    if (mode === 'allow' || mode === 'deny') {
        next[normalizedPath] = mode;
    }

    return next;
};

const normalizeCodrepresForDisplay = (codrepres) => {
    if (Array.isArray(codrepres)) return codrepres.join(', ');
    if (typeof codrepres === 'string') return codrepres.replace(/[{}"]+/g, '');
    return '';
};

const roleLabel = (role) => {
    const labels = {
        admin: 'Administrador',
        comercial: 'Comercial',
        decoandyou: 'Deco & You',
        almacen: 'Almacén',
        compras: 'Compras',
        ventas: 'Ventas',
        user: 'Usuario',
        rrhh: 'Recursos humanos',
        administracion: 'Administración',
        administrativo: 'Administrativo',
    };
    return labels[role] || role;
};

const fullName = (user) => [user.nombre, user.apellido1, user.apellido2].filter(Boolean).join(' ') || 'Sin nombre';

const initials = (user) => {
    const source = fullName(user) === 'Sin nombre' ? user.username : fullName(user);
    return String(source || 'U')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join('')
        .toUpperCase();
};

const apiRequest = async (path, options = {}) => {
    const response = await fetch(`${API_BASE_URL}${path}`, options);
    const contentType = response.headers.get('content-type') || '';

    if (!contentType.includes('application/json')) {
        const responseText = await response.text();
        const looksLikeHtml = /<!doctype html|<html/i.test(responseText);

        if (looksLikeHtml) {
            throw new Error(
                'La petición ha llegado al frontend en lugar del servidor. Revisa VITE_API_BASE_URL en Vercel y vuelve a desplegar.'
            );
        }

        throw new Error(responseText || `Respuesta no válida del servidor (HTTP ${response.status})`);
    }

    const data = await response.json();

    if (!response.ok) {
        if (response.status === 401) throw new Error('La sesión ha caducado. Vuelve a iniciar sesión.');
        if (response.status === 403) throw new Error('No tienes permisos para gestionar usuarios.');
        throw new Error(data?.message || `Error del servidor (HTTP ${response.status})`);
    }

    return data;
};

function GestionUsuarios() {
    const ptLabel = usePortugueseLabel();
    const [users, setUsers] = useState([]);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [newUser, setNewUser] = useState(INITIAL_USER_FORM);
    const [editUser, setEditUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const saveLock = useRef(false);
    const loadController = useRef(null);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const deleteUserLock = useRef(false);
    const [pendingDeleteUser, setPendingDeleteUser] = useState(null);
    const [errorMessage, setErrorMessage] = useState('');
    const [successMessage, setSuccessMessage] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');

    const token = useMemo(() => localStorage.getItem('token'), []);
    const authHeaders = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

    const resetMessages = () => {
        setErrorMessage('');
        setSuccessMessage('');
    };

    const fetchUsers = async () => {
        loadController.current?.abort();
        const controller = new AbortController();
        loadController.current = controller;
        setLoading(true);
        setLoadError('');

        try {
            const data = await apiRequest('/api/auth/users', { headers: authHeaders, signal: controller.signal });
            if (controller.signal.aborted) return;
            if (!Array.isArray(data)) throw new Error('Respuesta no válida del servidor');
            setUsers(data);
        } catch (error) {
            if (controller.signal.aborted) return;
            setUsers([]);
            setLoadError(error.message || 'Error cargando usuarios');
        } finally {
            if (!controller.signal.aborted) setLoading(false);
        }
    };

    useEffect(() => {
        fetchUsers();
        return () => loadController.current?.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const filteredUsers = useMemo(() => {
        const query = searchTerm.trim().toLowerCase();
        return users.filter((user) => {
            const matchesRole = roleFilter === 'all' || user.role === roleFilter;
            const haystack = [
                user.username,
                fullName(user),
                user.email,
                user.departamento,
                user.codrepre,
                normalizeCodrepresForDisplay(user.codrepres),
            ].join(' ').toLowerCase();
            return matchesRole && (!query || haystack.includes(query));
        });
    }, [users, searchTerm, roleFilter]);

    const handleOpenCreateModal = () => {
        if (saveLock.current || deleteUserLock.current) return;
        resetMessages();
        setNewUser(INITIAL_USER_FORM);
        setIsCreateModalOpen(true);
    };

    const handleCloseCreateModal = () => {
        setIsCreateModalOpen(false);
        setNewUser(INITIAL_USER_FORM);
    };

    const handleOpenEditModal = (user) => {
        if (saveLock.current || deleteUserLock.current || loadError || loading) return;
        resetMessages();
        setEditUser({
            id: user.id,
            username: user.username || '',
            role: user.role || 'user',
            nombre: user.nombre || '',
            apellido1: user.apellido1 || '',
            apellido2: user.apellido2 || '',
            dni: user.dni || '',
            tipo_jornada: user.tipo_jornada || 'intensiva',
            email: user.email || '',
            departamento: user.departamento || '',
            dias_vacaciones_anuales: user.dias_vacaciones_anuales ?? '',
            codrepre: user.codrepre || '',
            codrepres: normalizeCodrepresForDisplay(user.codrepres),
            route_access: normalizeRouteAccessMap(user.route_access),
        });
        setIsEditModalOpen(true);
    };

    const handleCloseEditModal = () => {
        setIsEditModalOpen(false);
        setEditUser(null);
    };

    const handleGeneratePassword = () => {
        setNewUser((previous) => ({
            ...previous,
            password: generatePassword(PASSWORD_LENGTH),
        }));
    };

    const handleNewUserChange = (field, value) => {
        setNewUser((previous) => ({ ...previous, [field]: value }));
    };

    const handleEditUserChange = (field, value) => {
        setEditUser((previous) => ({ ...previous, [field]: value }));
    };

    const handleEditUserRouteAccessChange = (path, mode) => {
        setEditUser((previous) => ({
            ...previous,
            route_access: updateRouteAccessMode(previous?.route_access, path, mode),
        }));
    };

    const handleResetEditUserRouteAccess = () => {
        setEditUser((previous) => ({
            ...previous,
            route_access: {},
        }));
    };

    const buildUserFormData = (userData) => {
        const formData = new FormData();
        formData.append('username', userData.username.trim());
        formData.append('password', userData.password);
        formData.append('role', userData.role);
        formData.append('nombre', userData.nombre.trim());
        formData.append('apellido1', userData.apellido1.trim());
        formData.append('apellido2', userData.apellido2.trim());
        formData.append('dni', userData.dni.trim());
        formData.append('tipo_jornada', userData.tipo_jornada);
        formData.append('email', userData.email.trim());
        formData.append('departamento', userData.departamento.trim());
        formData.append('dias_vacaciones_anuales', userData.dias_vacaciones_anuales);
        formData.append('codrepre', userData.codrepre.trim());
        formData.append('codrepres', userData.codrepres.trim());
        if (userData.imagenperfil) formData.append('imagen', userData.imagenperfil);
        return formData;
    };

    const handleCreateUser = async (event) => {
        event.preventDefault();
        if (saveLock.current || deleteUserLock.current) return;
        resetMessages();

        if (!newUser.username.trim() || !newUser.password || !newUser.role) {
            setErrorMessage('Usuario, contraseña y rol son obligatorios');
            return;
        }

        saveLock.current = true;
        setSaving(true);
        try {
            await apiRequest('/api/auth/users/create-with-image', {
                method: 'POST',
                headers: authHeaders,
                body: buildUserFormData(newUser),
            });
            handleCloseCreateModal();
            await fetchUsers();
            setSuccessMessage('Usuario creado correctamente');
        } catch (error) {
            console.error('Error creando usuario:', error);
            setErrorMessage(error.message || 'Error creando usuario');
        } finally {
            saveLock.current = false;
            setSaving(false);
        }
    };

    const handleUpdateUser = async (event) => {
        event.preventDefault();
        if (saveLock.current || deleteUserLock.current) return;
        resetMessages();

        if (!editUser?.id) {
            setErrorMessage('Usuario no válido');
            return;
        }

        if (!editUser.username.trim() || !editUser.role) {
            setErrorMessage('Usuario y rol son obligatorios');
            return;
        }

        saveLock.current = true;
        setSaving(true);
        try {
            const payload = {
                username: editUser.username.trim(),
                role: editUser.role,
                nombre: editUser.nombre.trim(),
                apellido1: editUser.apellido1.trim(),
                apellido2: editUser.apellido2.trim(),
                dni: editUser.dni.trim(),
                tipo_jornada: editUser.tipo_jornada,
                email: editUser.email.trim(),
                departamento: editUser.departamento.trim(),
                dias_vacaciones_anuales: editUser.dias_vacaciones_anuales,
                codrepre: editUser.codrepre.trim(),
                codrepres: editUser.codrepres.trim(),
                route_access: normalizeRouteAccessMap(editUser.route_access),
            };

            await apiRequest(`/api/auth/users/${editUser.id}`, {
                method: 'PUT',
                headers: { ...authHeaders, 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            handleCloseEditModal();
            await fetchUsers();
            setSuccessMessage('Usuario actualizado correctamente');
        } catch (error) {
            console.error('Error actualizando usuario:', error);
            setErrorMessage(error.message || 'Error actualizando usuario');
        } finally {
            saveLock.current = false;
            setSaving(false);
        }
    };

    const requestDeleteUser = (user) => {
        if (deleteUserLock.current || saveLock.current) return;
        resetMessages();
        setPendingDeleteUser(user);
    };

    const executeDeleteUser = async () => {
        if (!pendingDeleteUser?.id || deleteUserLock.current) return;
        deleteUserLock.current = true;
        resetMessages();
        setDeleting(true);

        try {
            await apiRequest(`/api/auth/users/${pendingDeleteUser.id}`, {
                method: 'DELETE',
                headers: authHeaders,
            });
            setPendingDeleteUser(null);
            await fetchUsers();
            setSuccessMessage('Usuario eliminado correctamente');
        } catch (error) {
            console.error('Error eliminando usuario:', error);
            setErrorMessage(error.message || 'Error eliminando usuario');
        } finally {
            deleteUserLock.current = false;
            setDeleting(false);
        }
    };

    return (
        <PageShell maxWidth="max-w-7xl" className="mt-16 sm:mt-20 cjm-phase5b-usuarios">
            <LocalizedElement><PageHeader
                eyebrow="Administración · Seguridad"
                title="Gestión de usuarios"
                description="Crea cuentas, asigna permisos y mantén actualizados los datos laborales desde una interfaz optimizada para móvil, tablet y ordenador."
                icon={FiUsers}
                actions={(
                    <button
                        type="button"
                        onClick={handleOpenCreateModal}
                        className="cjm-primary-button inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold sm:w-auto"
                    >
                        <FaPlus aria-hidden="true" />
                        <TranslatedText>Nuevo usuario</TranslatedText>
                    </button>
                )}
            /></LocalizedElement>

            {errorMessage && (
                <div className="cjm-alert cjm-alert-error mt-4" role="alert">{ptLabel(errorMessage)}</div>
            )}
            {successMessage && (
                <div className="cjm-alert cjm-alert-success mt-4" role="status">{ptLabel(successMessage)}</div>
            )}

            <LocalizedElement><section className="cjm-toolbar mt-5 sm:mt-6" aria-label="Filtros de usuarios">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_220px_auto] md:items-end">
                    <label className="block">
                        <span className="cjm-control-label"><TranslatedText>Buscar usuario</TranslatedText></span>
                        <span className="relative block">
                            <FiSearch className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--cjm-muted)]" />
                            <LocalizedElement><input
                                type="search"
                                value={searchTerm}
                                onChange={(event) => setSearchTerm(event.target.value)}
                                placeholder="Usuario, nombre, email o departamento"
                                className="cjm-input min-h-11 rounded-xl py-2.5 pl-10 pr-3"
                            /></LocalizedElement>
                        </span>
                    </label>

                    <label className="block">
                        <span className="cjm-control-label"><TranslatedText>Rol</TranslatedText></span>
                        <select
                            value={roleFilter}
                            onChange={(event) => setRoleFilter(event.target.value)}
                            className="cjm-input min-h-11 rounded-xl px-3 py-2.5"
                        >
                            <option value="all"><TranslatedText>Todos los roles</TranslatedText></option>
                            {roles.map((role) => (
                                <option key={role} value={role}>{ptLabel(roleLabel(role))}</option>
                            ))}
                        </select>
                    </label>

                    <span className="cjm-brand-chip min-h-11 justify-center px-3 py-2 text-sm font-semibold" role="status" aria-live="polite">
                        {loading || loadError ? '—' : <>{filteredUsers.length} <TranslatedText>de</TranslatedText> {users.length}</>}
                    </span>
                </div>
            </section></LocalizedElement>

            {loadError && <QueryError message={loadError} onRetry={fetchUsers} />}
            {!loadError && <section className="mt-5 sm:mt-6" aria-live="polite">
                <div className="hidden md:block cjm-table-shell">
                    <div className="cjm-table-scroller">
                        <table className="cjm-table min-w-[980px]">
                            <thead>
                                <tr>
                                    <th><TranslatedText>Usuario</TranslatedText></th>
                                    <th><TranslatedText>Nombre</TranslatedText></th>
                                    <th><TranslatedText>Email</TranslatedText></th>
                                    <th><TranslatedText>Rol</TranslatedText></th>
                                    <th><TranslatedText>Departamento</TranslatedText></th>
                                    <th><TranslatedText>Cod. repre</TranslatedText></th>
                                    <th><TranslatedText>Cod. repres</TranslatedText></th>
                                    <th className="text-right"><TranslatedText>Acciones</TranslatedText></th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan="8" className="py-10 text-center">
                                            <span className="inline-flex items-center gap-2 cjm-muted">
                                                <InlineSpinner className="h-4 w-4" srLabel="Cargando usuarios" />{"" + ptLabel("Cargando usuarios…") + " "}</span>
                                        </td>
                                    </tr>
                                ) : filteredUsers.length === 0 ? (
                                    <tr>
                                        <td colSpan="8" className="py-10 text-center cjm-muted">
                                            <TranslatedText>No hay usuarios que coincidan con los filtros.</TranslatedText>
                                        </td>
                                    </tr>
                                ) : filteredUsers.map((user) => (
                                    <tr key={user.id}>
                                        <td>
                                            <span className="flex items-center gap-3">
                                                <span className="cjm-icon-tile h-9 w-9 shrink-0 rounded-xl text-xs font-bold">
                                                    {initials(user)}
                                                </span>
                                                <span className="font-semibold app-text">{user.username}</span>
                                            </span>
                                        </td>
                                        <td>{fullName(user)}</td>
                                        <td>{user.email || '—'}</td>
                                        <td>
                                            <div className="flex flex-col items-start gap-1.5">
                                                <span className="cjm-badge">{ptLabel(roleLabel(user.role))}</span>
                                                {customRouteAccessCount(user.route_access) > 0 && (
                                                    <span className="cjm-muted text-[11px] font-medium">
                                                        {customRouteAccessCount(user.route_access)} <TranslatedText>personalizado</TranslatedText>{customRouteAccessCount(user.route_access) === 1 ? '' : 's'}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td>{user.departamento || '—'}</td>
                                        <td>{user.codrepre || '—'}</td>
                                        <td>{normalizeCodrepresForDisplay(user.codrepres) || '—'}</td>
                                        <td className="text-right">
                                            <span className="inline-flex gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenEditModal(user)}
                                                    className="cjm-icon-button inline-flex h-11 w-11 items-center justify-center rounded-xl"
                                                    aria-label={`Editar ${user.username}`}
                                                >
                                                    <FaEdit aria-hidden="true" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => requestDeleteUser(user)}
                                                    className="cjm-danger-button h-11 w-11 p-0"
                                                    aria-label={`Eliminar ${user.username}`}
                                                >
                                                    <FaTrash aria-hidden="true" />
                                                </button>
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="space-y-3 md:hidden">
                    {loading ? (
                        <div className="cjm-empty-state flex min-h-40 items-center justify-center">
                            <span className="inline-flex items-center gap-2 text-sm font-semibold app-text">
                                <InlineSpinner className="h-4 w-4" srLabel="Cargando usuarios" />{"" + ptLabel("Cargando usuarios…") + " "}</span>
                        </div>
                    ) : filteredUsers.length === 0 ? (
                        <div className="cjm-empty-state py-10">
                            <p className="font-semibold app-text"><TranslatedText>No hay usuarios</TranslatedText></p>
                            <p className="cjm-muted mt-2 text-sm"><TranslatedText>Prueba con otra búsqueda o rol.</TranslatedText></p>
                        </div>
                    ) : filteredUsers.map((user) => (
                        <article key={user.id} className="cjm-data-card">
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-3">
                                    <span className="cjm-icon-tile h-11 w-11 shrink-0 rounded-2xl text-sm font-bold">
                                        {initials(user)}
                                    </span>
                                    <div className="min-w-0">
                                        <h2 className="truncate text-base font-semibold app-text">{fullName(user)}</h2>
                                        <p className="cjm-muted truncate text-sm">@{user.username}</p>
                                    </div>
                                </div>
                                <div className="flex shrink-0 flex-col items-end gap-1">
                                    <span className="cjm-badge">{ptLabel(roleLabel(user.role))}</span>
                                    {customRouteAccessCount(user.route_access) > 0 && (
                                        <span className="cjm-muted text-[10px] font-medium">
                                            {customRouteAccessCount(user.route_access)} <TranslatedText>personalizado</TranslatedText>{customRouteAccessCount(user.route_access) === 1 ? '' : 's'}
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="mt-4 grid grid-cols-1 gap-2 text-sm">
                                <p className="flex items-start gap-2">
                                    <FiMail className="mt-0.5 shrink-0 text-[var(--cjm-primary-deep)]" />
                                    <span className="min-w-0 break-all app-text">{user.email || ptLabel("Sin email")}</span>
                                </p>
                                <p className="flex items-start gap-2">
                                    <FiBriefcase className="mt-0.5 shrink-0 text-[var(--cjm-primary-deep)]" />
                                    <span className="app-text">{user.departamento || ptLabel("Sin departamento")}</span>
                                </p>
                            </div>

                            {(user.codrepre || normalizeCodrepresForDisplay(user.codrepres)) && (
                                <div className="mt-3 rounded-xl border border-[var(--cjm-border)] bg-[var(--cjm-surface-muted)] px-3 py-2 text-xs cjm-muted">
                                    <TranslatedText>Representantes:</TranslatedText> {[user.codrepre, normalizeCodrepresForDisplay(user.codrepres)].filter(Boolean).join(' · ')}
                                </div>
                            )}

                            <div className="mt-4 grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleOpenEditModal(user)}
                                    className="cjm-secondary-button"
                                >
                                    <FaEdit aria-hidden="true" />
                                    Editar
                                </button>
                                <button
                                    type="button"
                                    onClick={() => requestDeleteUser(user)}
                                    className="cjm-danger-button"
                                >
                                    <FaTrash aria-hidden="true" />
                                    Eliminar
                                </button>
                            </div>
                        </article>
                    ))}
                </div>
            </section>}

            {isCreateModalOpen && (
                <LocalizedElement><UserModal
                    title="Crear nuevo usuario"
                    mode="create"
                    userData={newUser}
                    saving={saving}
                    error={errorMessage}
                    onClose={handleCloseCreateModal}
                    onSubmit={handleCreateUser}
                    onChange={handleNewUserChange}
                    onGeneratePassword={handleGeneratePassword}
                /></LocalizedElement>
            )}

            {isEditModalOpen && editUser && (
                <LocalizedElement><UserModal
                    title="Editar usuario"
                    mode="edit"
                    userData={editUser}
                    saving={saving}
                    error={errorMessage}
                    onClose={handleCloseEditModal}
                    onSubmit={handleUpdateUser}
                    onChange={handleEditUserChange}
                    onRouteAccessChange={handleEditUserRouteAccessChange}
                    onRouteAccessReset={handleResetEditUserRouteAccess}
                /></LocalizedElement>
            )}

            {pendingDeleteUser && (
                <LocalizedElement><ConfirmDialog
                    title="Eliminar usuario"
                    message={translateCurrent('¿Seguro que quieres eliminar a {user}? Esta acción no se puede deshacer.', { user: pendingDeleteUser.username })}
                    confirmLabel="Eliminar usuario"
                    onConfirm={executeDeleteUser}
                    onCancel={() => { if (!deleteUserLock.current) setPendingDeleteUser(null); }}
                    loading={deleting}
                    error={errorMessage}
                    destructive
                /></LocalizedElement>
            )}
        </PageShell>
    );
}

function UserModal({
    title,
    mode,
    userData,
    saving,
    error,
    onClose,
    onSubmit,
    onChange,
    onGeneratePassword,
    onRouteAccessChange,
    onRouteAccessReset,
}) {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
    const isCreateMode = mode === 'create';
    const dialogRef = useRef(null);
    const closeRef = useRef(onClose);
    const busyRef = useRef(saving);
    closeRef.current = onClose;
    busyRef.current = saving;
    useEffect(() => {
        const previous = document.activeElement;
        const dialog = dialogRef.current;
        dialog?.focus();
        const handleKey = event => {
            if (event.defaultPrevented) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                if (!busyRef.current) closeRef.current();
            } else keepFocusInside(event, dialog);
        };
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('keydown', handleKey);
            if (previous?.isConnected && (document.activeElement === document.body || dialog?.contains(document.activeElement))) previous.focus();
        };
    }, []);
    useEffect(() => { if (saving) dialogRef.current?.focus(); }, [saving]);

    return (
        <div
            className="cjm-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !saving) onClose();
            }}
        >
            <section ref={dialogRef} tabIndex={-1} aria-busy={saving} className="cjm-modal sm:max-w-4xl" role="dialog" aria-modal="true" aria-labelledby="user-modal-title">
                <div className="cjm-modal-header flex items-start justify-between gap-4 border-b px-4 py-4 sm:px-6">
                    <div className="min-w-0">
                        <p className="cjm-kicker"><TranslatedText>Administración de acceso</TranslatedText></p>
                        <h2 id="user-modal-title" className="mt-1 text-lg font-semibold app-text sm:text-xl">{uiPt(title)}</h2>
                        <p className="cjm-muted mt-1 text-sm">
                            {isCreateMode
                                ? ptLabel("Genera la contraseña y completa los datos del nuevo usuario.")
                                : ptLabel("Modifica los datos y permisos del usuario seleccionado.")}
                        </p>
                    </div>
                    <LocalizedElement><button
                        type="button"
                        onClick={onClose}
                        disabled={saving}
                        className="cjm-icon-button inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                        aria-label="Cerrar"
                    >
                        <FaTimes aria-hidden="true" />
                    </button></LocalizedElement>
                </div>

                <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
                    <div className="cjm-modal-body px-4 py-5 sm:px-6">
                        {error && <div role="alert" className="cjm-alert cjm-alert-error mb-4">{uiPt(error)}</div>}
                        <fieldset disabled={saving} className="min-w-0 border-0 p-0">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <LocalizedElement><FormField label="Usuario" required>
                                <input
                                    type="text"
                                    value={userData.username}
                                    onChange={(event) => onChange('username', event.target.value)}
                                    className="cjm-input min-h-11 rounded-xl px-3 py-2.5"
                                    required
                                />
                            </FormField></LocalizedElement>

                            {isCreateMode && (
                                <FormField label={ptLabel("Contraseña")} required>
                                    <div className="flex flex-col gap-2 sm:flex-row">
                                        <input
                                            type="text"
                                            value={userData.password}
                                            onChange={(event) => onChange('password', event.target.value)}
                                            className="cjm-input min-h-11 min-w-0 flex-1 rounded-xl px-3 py-2.5"
                                            required
                                        />
                                        <button
                                            type="button"
                                            onClick={onGeneratePassword}
                                            className="cjm-secondary-button shrink-0"
                                        >
                                            <FaKey aria-hidden="true" />
                                            <TranslatedText>Generar</TranslatedText>
                                        </button>
                                    </div>
                                </FormField>
                            )}

                            <FormField label={ptLabel("Rol")} required>
                                <select
                                    value={userData.role}
                                    onChange={(event) => onChange('role', event.target.value)}
                                    className="cjm-input min-h-11 rounded-xl px-3 py-2.5"
                                    required
                                >
                                    {roles.map((role) => <option key={role} value={role}>{ptLabel(roleLabel(role))}</option>)}
                                </select>
                            </FormField>

                            <LocalizedElement><FormField label="Tipo de jornada">
                                <select
                                    value={userData.tipo_jornada}
                                    onChange={(event) => onChange('tipo_jornada', event.target.value)}
                                    className="cjm-input min-h-11 rounded-xl px-3 py-2.5"
                                >
                                    {jornadas.map((jornada) => <option key={jornada} value={jornada}>{jornada}</option>)}
                                </select>
                            </FormField></LocalizedElement>

                            <FormField label={ptLabel("Nombre")}>
                                <input type="text" value={userData.nombre} onChange={(event) => onChange('nombre', event.target.value)} className="cjm-input min-h-11 rounded-xl px-3 py-2.5" />
                            </FormField>
                            <LocalizedElement><FormField label="Primer apellido">
                                <input type="text" value={userData.apellido1} onChange={(event) => onChange('apellido1', event.target.value)} className="cjm-input min-h-11 rounded-xl px-3 py-2.5" />
                            </FormField></LocalizedElement>
                            <LocalizedElement><FormField label="Segundo apellido">
                                <input type="text" value={userData.apellido2} onChange={(event) => onChange('apellido2', event.target.value)} className="cjm-input min-h-11 rounded-xl px-3 py-2.5" />
                            </FormField></LocalizedElement>
                            <LocalizedElement><FormField label="DNI">
                                <input type="text" value={userData.dni} onChange={(event) => onChange('dni', event.target.value.toUpperCase())} className="cjm-input min-h-11 rounded-xl px-3 py-2.5 uppercase" />
                            </FormField></LocalizedElement>
                            <LocalizedElement><FormField label="Email">
                                <input type="email" value={userData.email} onChange={(event) => onChange('email', event.target.value)} className="cjm-input min-h-11 rounded-xl px-3 py-2.5" />
                            </FormField></LocalizedElement>
                            <LocalizedElement><FormField label="Departamento">
                                <input type="text" value={userData.departamento} onChange={(event) => onChange('departamento', event.target.value)} className="cjm-input min-h-11 rounded-xl px-3 py-2.5" />
                            </FormField></LocalizedElement>
                            <LocalizedElement><FormField label="Días de vacaciones anuales">
                                <input type="number" min="0" value={userData.dias_vacaciones_anuales} onChange={(event) => onChange('dias_vacaciones_anuales', event.target.value)} className="cjm-input min-h-11 rounded-xl px-3 py-2.5" />
                            </FormField></LocalizedElement>
                            <LocalizedElement><FormField label="Representante principal">
                                <input type="text" value={userData.codrepre} onChange={(event) => onChange('codrepre', event.target.value.toUpperCase())} placeholder="020" className="cjm-input min-h-11 rounded-xl px-3 py-2.5 uppercase" />
                            </FormField></LocalizedElement>
                            <LocalizedElement><FormField label="Representantes adicionales">
                                <input type="text" value={userData.codrepres} onChange={(event) => onChange('codrepres', event.target.value.toUpperCase())} placeholder="021, 022, 030" className="cjm-input min-h-11 rounded-xl px-3 py-2.5 uppercase" />
                            </FormField></LocalizedElement>

                            {isCreateMode && (
                                <LocalizedElement><FormField label="Imagen de perfil" className="md:col-span-2">
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={(event) => onChange('imagenperfil', event.target.files?.[0] || null)}
                                        className="cjm-input min-h-11 rounded-xl px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#536f93] file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white"
                                    />
                                </FormField></LocalizedElement>
                            )}
                        </div>

                        {isCreateMode ? (
                            <div className="mt-6 rounded-2xl border border-[var(--cjm-border)] bg-[var(--cjm-surface-muted)] p-4">
                                <p className="text-sm font-semibold app-text"><TranslatedText>Permisos individuales</TranslatedText></p>
                                <p className="cjm-muted mt-1 text-sm leading-6">
                                    <TranslatedText>Primero crea el usuario. Después podrás editarlo y añadir o bloquear rutas concretas sin crear un rol nuevo.</TranslatedText>
                                </p>
                            </div>
                        ) : (
                            <RoutePermissionsEditor
                                role={userData.role}
                                routeAccess={userData.route_access}
                                onChange={onRouteAccessChange}
                                onReset={onRouteAccessReset}
                            />
                        )}
                        </fieldset>
                    </div>

                    <div className="cjm-modal-footer grid grid-cols-1 gap-2 border-t px-4 py-4 sm:flex sm:justify-end sm:px-6">
                        <button type="button" onClick={onClose} className="cjm-ghost-button" disabled={saving}>
                            <TranslatedText>Cancelar</TranslatedText>
                        </button>
                        <button
                            type="submit"
                            className="cjm-primary-button inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                            disabled={saving}
                        >
                            {saving && <InlineSpinner className="h-4 w-4 text-white" srLabel="Guardando" />}
                            {saving ? ptLabel("Guardando…") : isCreateMode ? ptLabel("Crear usuario") : ptLabel("Guardar cambios")}
                        </button>
                    </div>
                </form>
            </section>
        </div>
    );
}


function RoutePermissionsEditor({ role, routeAccess, onChange, onReset }) {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
    const [permissionSearch, setPermissionSearch] = useState('');
    const normalizedRole = String(role || '').trim().toLowerCase();
    const isAdmin = normalizedRole === 'admin';
    const customCount = customRouteAccessCount(routeAccess);

    const groupedRoutes = useMemo(() => {
        const query = permissionSearch.trim().toLowerCase();
        const filtered = AVAILABLE_ROUTES.filter((route) => {
            if (route.showInPermissionEditor === false) return false;
            if (!query) return true;
            return `${route.label} ${route.path}`.toLowerCase().includes(query);
        });

        return filtered.reduce((groups, route) => {
            const group = routeGroupLabel(route.path);
            if (!groups[group]) groups[group] = [];
            groups[group].push(route);
            return groups;
        }, {});
    }, [permissionSearch]);

    return (
        <section className="mt-6 border-t border-[var(--cjm-border)] pt-6" aria-labelledby="route-permissions-title">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="cjm-kicker"><TranslatedText>Permisos individuales</TranslatedText></p>
                    <h3 id="route-permissions-title" className="mt-1 text-base font-semibold app-text sm:text-lg">
                        <TranslatedText>Acceso a módulos y rutas</TranslatedText>
                    </h3>
                    <p className="cjm-muted mt-1 max-w-2xl text-sm leading-6">
                        <TranslatedText>El rol</TranslatedText> <strong>{ptLabel(roleLabel(normalizedRole))}</strong> <TranslatedText>define la base. Aquí solo guardas excepciones para este usuario.</TranslatedText>
                    </p>
                </div>

                <div className="flex w-full flex-col gap-2 sm:max-w-sm">
                    <label className="block w-full">
                        <span className="sr-only"><TranslatedText>Buscar permiso</TranslatedText></span>
                        <span className="relative block">
                            <FiSearch className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--cjm-muted)]" />
                            <LocalizedElement><input
                                type="search"
                                value={permissionSearch}
                                onChange={(event) => setPermissionSearch(event.target.value)}
                                placeholder="Buscar módulo o ruta"
                                className="cjm-input min-h-11 rounded-xl py-2.5 pl-10 pr-3"
                            /></LocalizedElement>
                        </span>
                    </label>
                    {customCount > 0 && !isAdmin && (
                        <button
                            type="button"
                            onClick={onReset}
                            className="cjm-secondary-button min-h-10 justify-center text-xs"
                        >
                            <TranslatedText>Restaurar permisos del rol (</TranslatedText>{customCount})
                        </button>
                    )}
                </div>
            </div>

            {isAdmin && (
                <div className="cjm-alert cjm-alert-success mt-4" role="status">
                    <TranslatedText>Los administradores conservan acceso completo. No es necesario crear excepciones individuales.</TranslatedText>
                </div>
            )}

            <div className="mt-5 space-y-5">
                {Object.entries(groupedRoutes).map(([group, routesInGroup]) => (
                    <div key={group}>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--cjm-muted)]">{group}</p>
                        <div className="space-y-2">
                            {routesInGroup.map((route) => {
                                const mode = getExactRouteAccessMode(routeAccess, route.path);
                                // El permiso de facturas H/HH no hereda el permiso general /clients.
                                const baseAllowed = route.specialPermission
                                    ? (isAdmin || normalizedRole === 'ventas')
                                    : userCanAccessRoute(normalizedRole, route.path, {});
                                const effectiveAllowed = route.specialPermission
                                    ? (isAdmin || mode === 'allow' || (normalizedRole === 'ventas' && mode !== 'deny'))
                                    : userCanAccessRoute(normalizedRole, route.path, routeAccess);
                                const individuallyManaged = route.individualAccess !== false;
                                const disabled = isAdmin || !individuallyManaged;

                                let statusLabel = route.specialPermission && !baseAllowed
                                    ? 'Por defecto · ocultas'
                                    : baseAllowed ? 'Heredado · permitido' : 'Heredado · sin acceso';
                                if (mode === 'allow') statusLabel = 'Permitido manualmente';
                                if (mode === 'deny') statusLabel = 'Bloqueado manualmente';
                                if (!individuallyManaged) statusLabel = route.accessNote || 'Gestión específica';

                                return (
                                    <div
                                        key={route.path}
                                        className="grid gap-3 rounded-2xl border border-[var(--cjm-border)] bg-[var(--cjm-surface)] p-3 sm:grid-cols-[minmax(0,1fr)_190px] sm:items-center sm:p-4"
                                    >
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className="font-semibold app-text">{uiPt(route.label)}</p>
                                                <span className={`cjm-badge ${effectiveAllowed ? '' : 'opacity-70'}`}>
                                                    {uiPt(statusLabel)}
                                                </span>
                                            </div>
                                            {route.specialPermission ? (
                                                <p className="cjm-muted mt-1 text-xs leading-5">{"" + ptLabel("Controla la visibilidad de las series H y HH. En Clientes, Admin y Ventas las ven por defecto.") + " "}</p>
                                            ) : (
                                                <p className="cjm-muted mt-1 break-all font-mono text-[11px] sm:text-xs">{route.path}</p>
                                            )}
                                        </div>

                                        <select
                                            value={individuallyManaged ? mode : 'inherit'}
                                            onChange={(event) => onChange?.(route.path, event.target.value)}
                                            disabled={disabled}
                                            className="cjm-input min-h-11 w-full rounded-xl px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                                            aria-label={ptLabel("Permiso para {p0}", {p0: (route.label)})}
                                        >
                                            <option value="inherit">{route.specialPermission && !baseAllowed ? ptLabel("Ocultas (por defecto)") : <TranslatedText>Heredar del rol</TranslatedText>}</option>
                                            <option value="allow"><TranslatedText>Dar acceso</TranslatedText></option>
                                            <option value="deny"><TranslatedText>Bloquear acceso</TranslatedText></option>
                                        </select>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ))}

                {Object.keys(groupedRoutes).length === 0 && (
                    <div className="cjm-empty-state py-8">
                        <p className="font-semibold app-text"><TranslatedText>No hay rutas que coincidan</TranslatedText></p>
                        <p className="cjm-muted mt-1 text-sm"><TranslatedText>Prueba con otro término de búsqueda.</TranslatedText></p>
                    </div>
                )}
            </div>
        </section>
    );
}

function FormField({ label, required = false, children, className = '' }) {
    const uiPt = useUiPortuguese();
    return (
        <label className={`block ${className}`}>
            <span className="cjm-control-label">
                {uiPt(label)}
                {required && <span className="text-red-500"> *</span>}
            </span>
            {children}
        </label>
    );
}

export default GestionUsuarios;
