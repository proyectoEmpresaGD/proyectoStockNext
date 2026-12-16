import { usePortugueseLabel as useUiPortuguese } from "../i18n/LanguageContext.jsx";
import { usePortugueseLabel } from '../i18n/LanguageContext.jsx';
import FairBlock from '../components/vacaciones/FairBlock';
import { getActiveLocale } from '../i18n/locale.js';
import { translateCurrent } from '../i18n/translations.js';
import LocalizedElement from '../i18n/LocalizedElement.jsx';
import TranslatedText from '../i18n/TranslatedText.jsx';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, LayoutDashboard, ListChecks, LockKeyhole, RefreshCw, Settings2, ShieldCheck, UserCircle2, UsersRound } from 'lucide-react';
import { useAuthContext } from '../Auth/AuthContext';
import PageShell from '../common/PageShell';
import VacacionesCalendar from '../components/vacaciones/VacacionesCalendar';
import CapacityRulesPanel from '../components/vacaciones/CapacityRulesPanel';
import VacationBalanceAdjustments from '../components/vacaciones/VacationBalanceAdjustments';
import VacationManagerDashboard from '../components/vacaciones/VacationManagerDashboard';
import VacationYearSettings from '../components/vacaciones/VacationYearSettings';
import VacationParticipantsPanel from '../components/vacaciones/VacationParticipantsPanel';
import VacationAuditLog from '../components/vacaciones/VacationAuditLog';
import VacationNotifications from '../components/vacaciones/VacationNotifications';
import VacationManagerCreateRequest from '../components/vacaciones/VacationManagerCreateRequest';
import VacationChangeRequests from '../components/vacaciones/VacationChangeRequests';
import VacationYearReadiness from '../components/vacaciones/VacationYearReadiness';
import VacationDailyCoverage from '../components/vacaciones/VacationDailyCoverage';
import VacationExports from '../components/vacaciones/VacationExports';
import useVacationModuleAccess from '../hooks/useVacationModuleAccess';
import { isWeekendDate, validateVacationEndpoints } from '../utils/vacationWorkSchedule';
import { VacationPlanner, HolidayList } from '../components/vacaciones/VacationPlanner';
import { useLanguage } from '../i18n/LanguageContext';

const API_BASE = import.meta.env.VITE_API_BASE_URL;
const VACATION_SYSTEM_START_YEAR = 2026;

const statusStyles = {
    pendiente: 'bg-amber-50 text-amber-700 border-amber-200',
    aprobada: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    rechazada: 'bg-rose-50 text-rose-700 border-rose-200',
    cancelada: 'bg-slate-100 text-slate-700 border-slate-200'
};

const defaultStats = { pendientes: 0, aprobadas: 0, rechazadas: 0, canceladas: 0, dias_aprobados: 0 };

const defaultBalance = {year:null, configuracion:{permitir_solicitudes:false}};

const defaultBlockedWeek = { departamento: '', fecha_inicio: '', fecha_fin: '', motivo: '' };
const defaultNonWorkingDay = { fecha: '', descripcion: '', ambito: 'Montilla, Córdoba, España' };

function formatDate(dateValue) {
    if (!dateValue) return '—';
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? dateValue+'T12:00:00' : dateValue);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(getActiveLocale());
}

function getDaysLabel(days) {
    const numericDays = Number(days || 0);
    return `${numericDays} día${numericDays === 1 ? '' : 's'}`;
}

function RecursosHumanosContent() {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
    const { user, token } = useAuthContext();
    const isManager = ['admin', 'rrhh'].includes(String(user?.role || '').toLowerCase());

    const [solicitudes, setSolicitudes] = useState([]);
    const [stats, setStats] = useState(defaultStats);
    const [balance, setBalance] = useState(defaultBalance);
    const [blockedWeeks, setBlockedWeeks] = useState([]);
    const [nonWorkingDays, setNonWorkingDays] = useState([]);

    const [employeesSummary, setEmployeesSummary] = useState([]);
    const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
    const [employeeTimeline, setEmployeeTimeline] = useState([]);
    const [employeeTimelineLoading, setEmployeeTimelineLoading] = useState(false);

    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const currentYear = new Date().getFullYear();
    const [activeTab, setActiveTab] = useState(() => (isManager ? 'rrhh' : 'usuario'));
    const [managerSection, setManagerSection] = useState('resumen');
    const [managementYear, setManagementYear] = useState(Math.max(2027,currentYear));
    const [personalYear, setPersonalYear] = useState(Math.max(2027,currentYear));
    const [personalSection, setPersonalSection] = useState('plan');
    const [settings, setSettings] = useState('year');
    const [success, setSuccess] = useState('');
    const {language,t} = useLanguage();
    const english = language === 'en';
    const copy = (es,en) => language === 'pt' ? t(es) : english ? en : es;
    const loadId = useRef(0);
    const [calendarRefreshKey, setCalendarRefreshKey] = useState(0);
    const [calendarMutation, setCalendarMutation] = useState(null);

    const [filtros, setFiltros] = useState({ estado: '', month: '', empleado: '' });
    const [form, setForm] = useState({ fecha_inicio: '', fecha_fin: '', motivo: '' });
    const personalRequestLock = useRef(false);
    const [personalSubmitting, setPersonalSubmitting] = useState(false);
    const [blockedWeekForm, setBlockedWeekForm] = useState(defaultBlockedWeek);
    const [nonWorkingDayForm, setNonWorkingDayForm] = useState(defaultNonWorkingDay);
    const [showGuide, setShowGuide] = useState(false);
    const [decision, setDecision] = useState({ id: null, estado: 'aprobada', comentario_rrhh: '', forzar_excepcion: false, motivo_excepcion: '' });
    const [changeRequest, setChangeRequest] = useState({ item: null, tipo: 'modificacion', fecha_inicio_nueva: '', fecha_fin_nueva: '', motivo: '' });

    useEffect(() => {
        if (isManager) setActiveTab('rrhh');
    }, [isManager]);

    const selectedYear = useMemo(
        () => (activeTab === 'rrhh' && isManager ? managementYear : personalYear),
        [activeTab, isManager, managementYear, personalYear]
    );

    const yearOptions = useMemo(() => {
        const startYear = Math.min(VACATION_SYSTEM_START_YEAR, currentYear);
        const endYear = currentYear + 1;
        return Array.from({ length: endYear - startYear + 1 }, (_, index) => startYear + index);
    }, [currentYear]);

    const isSelectedYearClosed = selectedYear===2026 || Boolean(balance?.configuracion?.cerrado);
    const personal = activeTab==='usuario';
    const ready = balance.year===selectedYear && Array.isArray(balance.festivos);
    const switchTab = tab => {
        if(tab===activeTab) return;
        setFiltros({estado:'',month:'',empleado:''});
        setSolicitudes([]);
        setActiveTab(tab);
    };

    useEffect(() => {
        if (filtros.month && !filtros.month.startsWith(`${selectedYear}-`)) {
            setFiltros((current) => ({ ...current, month: '' }));
        }
    }, [selectedYear, filtros.month]);

    useEffect(() => {
        setForm({ fecha_inicio: '', fecha_fin: '', motivo: '' });
        setSuccess('');
        setDecision({ id: null, estado: 'aprobada', comentario_rrhh: '', forzar_excepcion: false, motivo_excepcion: '' });
        setChangeRequest({ item: null, tipo: 'modificacion', fecha_inicio_nueva: '', fecha_fin_nueva: '', motivo: '' });
        if (isManager) {
            setBlockedWeekForm(defaultBlockedWeek);
            setNonWorkingDayForm(defaultNonWorkingDay);
        }
    }, [selectedYear, isManager, activeTab]);

    const departmentOptions = useMemo(
        () => [...new Set(employeesSummary.map((item) => String(item.departamento || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
        [employeesSummary]
    );

    const queryParams = useMemo(() => {
        const params = new URLSearchParams();
        params.set('year', String(selectedYear));
        if (personal) params.set('mine','1');
        if (filtros.estado) params.set('estado', filtros.estado);

        if (filtros.month) params.set('month', filtros.month);
        if (isManager && !personal && filtros.empleado.trim()) params.set('empleado', filtros.empleado.trim());

        return params.toString();
    }, [filtros, personal, isManager, selectedYear]);


    const setSafeFallback = useCallback(() => {
        setSolicitudes([]);
        setStats(defaultStats);
        setBalance(defaultBalance);
        setBlockedWeeks([]);
        setNonWorkingDays([]);
        setEmployeesSummary([]);
        setSelectedEmployeeId('');
        setEmployeeTimeline([]);
    }, []);

    const fetchData = useCallback(async () => {
        if (!token) return;
        const id=++loadId.current;
        setIsLoading(true);
        setError('');

        try {
            const requests = [
                fetch(`${API_BASE}/api/vacaciones${queryParams ? `?${queryParams}` : ''}`, {
                    headers: { Authorization: `Bearer ${token}` }
                }),
                fetch(`${API_BASE}/api/vacaciones/stats?year=${selectedYear}${personal?'&mine=1':''}`, {
                    headers: { Authorization: `Bearer ${token}` }
                }),
                fetch(`${API_BASE}/api/vacaciones/balance?year=${selectedYear}`, {
                    headers: { Authorization: `Bearer ${token}` }
                })
            ];


            if (isManager && !personal) {
                requests.push(
                    fetch(`${API_BASE}/api/vacaciones/blocked-weeks?year=${selectedYear}`, {
                        headers: { Authorization: `Bearer ${token}` }
                    }),
                    fetch(`${API_BASE}/api/vacaciones/non-working-days?year=${selectedYear}`, {
                        headers: { Authorization: `Bearer ${token}` }
                    }),
                    fetch(`${API_BASE}/api/vacaciones/employees-summary?year=${selectedYear}`, {
                        headers: { Authorization: `Bearer ${token}` }
                    })
                );
            }

            const responses = await Promise.all(requests);

            // Si alguna respuesta falla, intenta leer el body para mostrar un error más útil
            const firstBad = responses.find((r) => !r.ok);
            if (firstBad) {
                let msg = 'No se pudo cargar la información de vacaciones. Revisa API/credenciales.';
                try {
                    const body = await firstBad.json();
                    msg = body?.error || msg;
                } catch {
                    // ignore parse
                }
                throw new Error(msg);
            }

            // Parse robusto (evita depender de posiciones “fantasma” cuando no eres RRHH)
            const solicitudesData = await responses[0].json();
            const statsData = await responses[1].json();
            const balanceData = await responses[2].json();

            let blockedWeeksData = [];
            let nonWorkingDaysData = [];
            let employeesSummaryData = [];

            if (isManager && !personal) {
                blockedWeeksData = await responses[3].json();
                nonWorkingDaysData = await responses[4].json();
                employeesSummaryData = await responses[5].json();
            }
            if(id!==loadId.current) return;
            setSolicitudes(Array.isArray(solicitudesData) ? solicitudesData : []);
            setStats(statsData || defaultStats);
            setBalance(balanceData || defaultBalance);
            setBlockedWeeks(Array.isArray(blockedWeeksData) ? blockedWeeksData : []);
            setNonWorkingDays(Array.isArray(nonWorkingDaysData) ? nonWorkingDaysData : []);

            const summaryRows = Array.isArray(employeesSummaryData) ? employeesSummaryData : [];
            setEmployeesSummary(summaryRows);
            setCalendarRefreshKey((value) => value + 1);

            if (isManager && !personal) setSelectedEmployeeId(old =>
                summaryRows.some(r=>String(r.empleado_id)===old) ? old : String(summaryRows[0]?.empleado_id ?? ''));
        } catch (err) {
            if(id!==loadId.current) return;
            setError(err?.message || 'Error inesperado al cargar vacaciones.');
            setSafeFallback();
        } finally {
            if (id===loadId.current) setIsLoading(false);
        }
    }, [token, queryParams, selectedYear, isManager, personal, setSafeFallback]);


    useEffect(() => {
        fetchData();
    }, [fetchData]);


    const handleVacationDataChanged = useCallback((payload = null) => {
        if (payload?.solicitud?.id) {
            setCalendarMutation({ ...payload, nonce: Date.now() });
        }

        // Fuerza la recarga del calendario de forma independiente al resto del panel.
        // Así un fallo secundario en resumen/saldos no deja fechas antiguas visibles.
        setCalendarRefreshKey((value) => value + 1);
        void fetchData();
    }, [fetchData]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (personalRequestLock.current || !token || balance.configuracion?.permitir_solicitudes === false) return;
        setError('');
        setSuccess('');

        const endpointError = validateVacationEndpoints(form.fecha_inicio, form.fecha_fin);
        if (endpointError) {
            setError(endpointError);
            return;
        }

        personalRequestLock.current = true;
        setPersonalSubmitting(true);
        try {
            const res = await fetch(`${API_BASE}/api/vacaciones`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify(form)
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'No se pudo guardar la solicitud.');

            setForm({ fecha_inicio: '', fecha_fin: '', motivo: '' });
            setSuccess(copy('Solicitud enviada. RRHH revisará tus fechas.','Request submitted for HR review.'));
            setPersonalSection('history');
            if (filtros.estado || filtros.month || filtros.empleado) setFiltros({estado:'',month:'',empleado:''});
            handleVacationDataChanged({ solicitud: data?.solicitud || data });
        } catch (err) {
            setError(err.message);
        } finally {
            personalRequestLock.current = false;
            setPersonalSubmitting(false);
        }
    };

    const handleDecision = async () => {
        if (!decision.id) return;

        try {
            const res = await fetch(`${API_BASE}/api/vacaciones/${decision.id}/status`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    estado: decision.estado,
                    comentario_rrhh: decision.comentario_rrhh,
                    forzar_excepcion: Boolean(decision.forzar_excepcion),
                    motivo_excepcion: decision.motivo_excepcion || ''
                })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el estado.');

            setDecision({ id: null, estado: 'aprobada', comentario_rrhh: '', forzar_excepcion: false, motivo_excepcion: '' });
            fetchData();
        } catch (err) {
            setError(err.message);
        }
    };

    const openChangeRequest = (item) => {
        setChangeRequest({
            item,
            tipo: 'modificacion',
            fecha_inicio_nueva: String(item?.fecha_inicio || '').slice(0, 10),
            fecha_fin_nueva: String(item?.fecha_fin || '').slice(0, 10),
            motivo: ''
        });
    };

    const submitChangeRequest = async () => {
        if (!changeRequest.item) return;
        if (changeRequest.tipo === 'modificacion') {
            const endpointError = validateVacationEndpoints(changeRequest.fecha_inicio_nueva, changeRequest.fecha_fin_nueva);
            if (endpointError) {
                setError(endpointError);
                return;
            }
        }
        try {
            const response = await fetch(`${API_BASE}/api/vacaciones/${changeRequest.item.id}/change-request`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tipo: changeRequest.tipo,
                    fecha_inicio_nueva: changeRequest.tipo === 'modificacion' ? changeRequest.fecha_inicio_nueva : null,
                    fecha_fin_nueva: changeRequest.tipo === 'modificacion' ? changeRequest.fecha_fin_nueva : null,
                    motivo: changeRequest.motivo
                })
            });
            const body = await response.json();
            if (!response.ok) throw new Error(body?.error || 'No se pudo registrar la petición de cambio.');
            setChangeRequest({ item: null, tipo: 'modificacion', fecha_inicio_nueva: '', fecha_fin_nueva: '', motivo: '' });
            setCalendarRefreshKey((value) => value + 1);
            fetchData();
        } catch (err) {
            setError(err?.message || 'No se pudo registrar la petición de cambio.');
        }
    };

    const cancelOwnRequest = async (id) => {
        try {
            const res = await fetch(`${API_BASE}/api/vacaciones/${id}/cancel`, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${token}` }
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'No se pudo cancelar la solicitud.');
            fetchData();
        } catch (err) {
            setError(err.message);
        }
    };

    const saveBlock = async (period) => {
        const res = await fetch(`${API_BASE}/api/vacaciones/blocked-weeks`, {
            method:'POST',
            headers:{'Content-Type':'application/json', Authorization:`Bearer ${token}`},
            body:JSON.stringify(period)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo guardar el bloqueo.');
        await fetchData();
    };

    const handleBlockedWeekSubmit = async (e) => {
        e.preventDefault();
        try {
            await saveBlock(blockedWeekForm);
            setBlockedWeekForm(defaultBlockedWeek);
        } catch (err) {
            setError(err.message);
        }
    };

    const toggleBlockedWeek = async (id, activa) => {
        try {
            const res = await fetch(`${API_BASE}/api/vacaciones/blocked-weeks/${id}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ activa })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'No se pudo actualizar la semana bloqueada.');
            fetchData();
        } catch (err) {
            setError(err.message);
        }
    };

    const deleteBlockedWeek = async (id) => {
        try {
            const res = await fetch(`${API_BASE}/api/vacaciones/blocked-weeks/${id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` }
            });

            if (!res.ok && res.status !== 204) {
                const data = await res.json();
                throw new Error(data.error || 'No se pudo eliminar la semana bloqueada.');
            }

            fetchData();
        } catch (err) {
            setError(err.message);
        }
    };

    const handleNonWorkingDaySubmit = async (e) => {
        e.preventDefault();
        try {
            const res = await fetch(`${API_BASE}/api/vacaciones/non-working-days`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify(nonWorkingDayForm)
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'No se pudo guardar el día no laborable.');

            setNonWorkingDayForm(defaultNonWorkingDay);
            fetchData();
        } catch (err) {
            setError(err.message);
        }
    };

    const toggleNonWorkingDay = async (id, activa) => {
        try {
            const res = await fetch(`${API_BASE}/api/vacaciones/non-working-days/${id}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ activa })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el día no laborable.');
            fetchData();
        } catch (err) {
            setError(err.message);
        }
    };

    const deleteNonWorkingDay = async (id) => {
        try {
            const res = await fetch(`${API_BASE}/api/vacaciones/non-working-days/${id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` }
            });

            if (!res.ok && res.status !== 204) {
                const data = await res.json();
                throw new Error(data.error || 'No se pudo eliminar el día no laborable.');
            }
            fetchData();
        } catch (err) {
            setError(err.message);
        }
    };

    const selectedEmployeeSummary = useMemo(
        () => employeesSummary.find((row) => String(row.empleado_id) === String(selectedEmployeeId)) || null,
        [employeesSummary, selectedEmployeeId]
    );

    const fetchEmployeeTimeline = useCallback(async () => {
        if (!token || !isManager || personal || managerSection!=='empleados' || !selectedEmployeeId) {
            setEmployeeTimeline([]);
            return;
        }

        setEmployeeTimelineLoading(true);
        try {
            const res = await fetch(
                `${API_BASE}/api/vacaciones/employees/${selectedEmployeeId}/timeline?year=${selectedYear}`,
                { headers: { Authorization: `Bearer ${token}` } }
            );

            if (!res.ok) {
                let msg = 'No se pudo cargar el historial del empleado.';
                try {
                    const body = await res.json();
                    msg = body?.error || msg;
                } catch {
                    // ignore
                }
                throw new Error(msg);
            }

            const data = await res.json();
            setEmployeeTimeline(Array.isArray(data) ? data : []);
        } catch (err) {
            setError(err.message);
            setEmployeeTimeline([]);
        } finally {
            setEmployeeTimelineLoading(false);
        }
    }, [token, isManager, selectedEmployeeId, selectedYear, personal, managerSection, calendarRefreshKey]);

    useEffect(() => {
        fetchEmployeeTimeline();
    }, [fetchEmployeeTimeline]);



    if (!token) {
        return (
            <PageShell maxWidth="max-w-5xl">
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
                    <h2 className="text-xl font-semibold"><TranslatedText>Acceso no autorizado</TranslatedText></h2>
                    <p className="mt-2 text-sm"><TranslatedText>Debes iniciar sesión para acceder al módulo de RRHH / Vacaciones.</TranslatedText></p>
                </div>
            </PageShell>
        );
    }

    return (
        <PageShell maxWidth="max-w-7xl" className="cjm-phase5b-rrhh">
            <header className="vp-head">
                <div><h1>{copy('Vacaciones','Leave')}</h1>
                    <select aria-label={copy('Año','Year')} value={selectedYear} onChange={e=>(personal?setPersonalYear:setManagementYear)(Number(e.target.value))}>
                        {yearOptions.map(y=><option key={y} value={y}>{y}{y===2026?copy(' · Pruebas',' · Test'):''}</option>)}
                    </select>
                    {ready && <small>{isSelectedYearClosed ? copy('HISTÓRICO','HISTORY') : balance.configuracion.permitir_solicitudes ? copy('SOLICITUDES ABIERTAS','OPEN') : copy('EN PREPARACIÓN','PLANNING')}</small>}
                </div>
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <VacationNotifications
                            apiBase={API_BASE}
                            token={token}
                            refreshKey={calendarRefreshKey}
                            onOpenNotification={(notification) => {
                                const notificationYear = Number(notification?.solicitud_year);
                                if (isManager && activeTab === 'rrhh') {
                                    if (Number.isInteger(notificationYear) && notificationYear>=2026) setManagementYear(notificationYear);
                                    setManagerSection('solicitudes');
                                    requestAnimationFrame(() => document.getElementById('rrhh-solicitudes')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
                                } else {
                                    if (Number.isInteger(notificationYear) && notificationYear>=2026) setPersonalYear(notificationYear);
                                    setPersonalSection('history');
                                    requestAnimationFrame(() => document.getElementById('mis-solicitudes')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
                                }
                            }}
                        />
                        <button
                            type="button"
                            onClick={fetchData}
                            className="inline-flex w-fit items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                        >
                            <RefreshCw size={15} /> <TranslatedText>Actualizar datos</TranslatedText>
                        </button>
                    </div>
                </div>

            </header>
            {isManager && <nav className="vp-nav" aria-label="Vista">
                <button aria-pressed={personal} onClick={()=>switchTab('usuario')}>{copy('Mis vacaciones','My leave')}</button>
                <button aria-pressed={!personal} onClick={()=>switchTab('rrhh')}>{copy('Gestionar equipo','Manage team')}</button>
                {!personal && <button onClick={()=>setShowGuide(true)}>{copy('Ayuda','Help')}</button>}
            </nav>}
            {error && <p className="my-3 rounded-xl bg-rose-50 p-4 text-rose-800" role="alert">{uiPt(error)}</p>}
            {success && personal && <p role="status" className="my-3 rounded-xl bg-emerald-50 p-4 text-emerald-800">{uiPt(success)}</p>}
            {!ready && !error && <p role="status">{isLoading || !balance.year ? copy('Cargando vacaciones…','Loading…') : copy('Actualiza el servidor de vacaciones para consultar el calendario.','Update the leave server.')}</p>}
            {selectedYear===2026 && <p className="vp-note">{copy('Año de pruebas. Los saldos de 2026 no pasan a 2027.','Test year. Balances do not carry into 2027.')}</p>}
            {ready && personal && (<div>
                <nav className="vp-nav" aria-label={copy('Mis vacaciones','My leave')}>
                    {Object.entries({plan:copy('Planificar','Plan leave'),calendar:copy('Disponibilidad','Availability'),history:copy('Mis solicitudes','My requests'),days:copy('Festivos','Holidays')}).map(([key,title])=>
                        <button key={key} aria-pressed={personalSection===key} onClick={()=>{setPersonalSection(key);setSuccess('');setError('');}}>{uiPt(title)}</button>)}
                </nav>
                {personalSection==='plan' && <VacationPlanner english={english} balance={balance} form={form} setForm={setForm} busy={personalSubmitting||isLoading} onSubmit={handleSubmit} onCalendar={()=>setPersonalSection('calendar')} error={error}/>}
                {personalSection==='days' && <HolidayList english={english} balance={balance}/>}
                {personalSection==='calendar' && (
                    <VacacionesCalendar key={selectedYear}
                        apiBase={API_BASE}
                        token={token}
                        isManager={false}
                        refreshKey={calendarRefreshKey}
                        year={selectedYear}
                        requestMutation={calendarMutation}
                        onSelectRange={({ fecha_inicio, fecha_fin }) => {
                            if (personalRequestLock.current) return;
                            setForm((current) => ({ ...current, fecha_inicio, fecha_fin }));
                            setPersonalSection('plan'); setSuccess('');
                            requestAnimationFrame(() => document.getElementById('vacaciones-request-form')?.scrollIntoView({block:'center'}));
                        }}
                    />
                )}
                {personalSection==='history' && <div className="space-y-5">
                        <RequestsTable
                            isLoading={isLoading}
                            solicitudes={solicitudes}
                            filtros={filtros}
                            setFiltros={setFiltros}
                            isManager={false}
                            setDecision={setDecision}
                            cancelOwnRequest={cancelOwnRequest}
                            requestApprovedChange={openChangeRequest}
                            year={selectedYear}
                            yearClosed={isSelectedYearClosed}
                            sectionId="mis-solicitudes"
                        />
                        <VacationChangeRequests
                            apiBase={API_BASE}
                            token={token}
                            year={selectedYear}
                            isManager={false}
                            refreshKey={calendarRefreshKey}
                        />
                </div>}
                </div>
            )}

            {ready && !personal && isManager && (
                <div className="space-y-5" key={selectedYear}>
                    <section className="rounded-2xl bg-white p-3">
                        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
                            <LocalizedElement><ManagerSectionButton icon={<LayoutDashboard size={16} />} label="Resumen" active={managerSection === 'resumen'} onClick={() => setManagerSection('resumen')} /></LocalizedElement>
                            <LocalizedElement><ManagerSectionButton icon={<CalendarDays size={16} />} label="Calendario" active={managerSection === 'calendario'} onClick={() => setManagerSection('calendario')} /></LocalizedElement>
                            <ManagerSectionButton icon={<ListChecks size={16} />} label={ptLabel("Solicitudes ({p0})", {p0: (stats.pendientes || 0)})} active={managerSection === 'solicitudes'} onClick={() => setManagerSection('solicitudes')} />
                            <LocalizedElement><ManagerSectionButton icon={<UsersRound size={16} />} label="Empleados" active={managerSection === 'empleados'} onClick={() => setManagerSection('empleados')} /></LocalizedElement>
                            <LocalizedElement><ManagerSectionButton icon={<Settings2 size={16} />} label="Configuración" active={managerSection === 'configuracion'} onClick={() => setManagerSection('configuracion')} /></LocalizedElement>
                        </div>
                    </section>

                    {managerSection==='resumen' && <>
                        <section className="vp-note">
                            <div><strong>{copy('Solicitudes pendientes','Pending requests')} · {stats.pendientes}</strong>
                            <p>{nonWorkingDays.filter(d=>d.activa).length} {copy('festivos activos','active holidays')} · {employeesSummary.length} {copy('participantes','participants')}</p></div>
                            <button onClick={()=>{setFiltros({estado:'pendiente',month:'',empleado:''});setManagerSection('solicitudes');}}>{copy('Revisar solicitudes','Review requests')} →</button>
                        </section>
                        {selectedYear!==2026 && !balance.configuracion.permitir_solicitudes && !isSelectedYearClosed && <>
                            <VacationYearReadiness apiBase={API_BASE} token={token} year={selectedYear} refreshKey={calendarRefreshKey}/>
                            <nav className="vp-nav">
                            <button onClick={()=>setManagerSection('empleados')}>{copy('1. Revisar accesos','1. Check access')}</button>
                            <button onClick={()=>{setSettings('days');setManagerSection('configuracion');}}>{copy('2. Ver festivos','2. Check holidays')}</button>
                            <button onClick={()=>{setSettings('year');setManagerSection('configuracion');}}>{copy('3. Configurar apertura','3. Configure opening')}</button>
                            </nav>
                        </>}
                        <details className="vp-fold" open={balance.configuracion.permitir_solicitudes}><summary>{copy('Planificación y cobertura','Planning and coverage')}</summary>
                        <VacationManagerDashboard
                            apiBase={API_BASE}
                            token={token}
                            year={selectedYear}
                            employeesSummary={employeesSummary}
                            nonWorkingDays={nonWorkingDays}
                            onOpenSection={setManagerSection}
                        />

                        </details>
                    </>}

                    {managerSection === 'calendario' && (
                        <div id="rrhh-calendario" className="scroll-mt-24 space-y-6">
                            <VacacionesCalendar
                                apiBase={API_BASE}
                                token={token}
                                isManager
                                refreshKey={calendarRefreshKey}
                                year={selectedYear}
                                requestMutation={calendarMutation}
                            />
                            <VacationDailyCoverage
                                apiBase={API_BASE}
                                token={token}
                                year={selectedYear}
                                refreshKey={calendarRefreshKey}
                            />
                        </div>
                    )}

                    {managerSection === 'solicitudes' && (
                        <div id="rrhh-solicitudes" className="scroll-mt-24 space-y-6">
                            {!isSelectedYearClosed && <details className="vp-fold"><summary>{copy('Registrar vacaciones para un empleado','Add employee leave')}</summary>
                            <VacationManagerCreateRequest
                                apiBase={API_BASE}
                                token={token}
                                year={selectedYear}
                                yearClosed={isSelectedYearClosed}
                                onChanged={handleVacationDataChanged}
                            />
                            </details>}
                            <VacationChangeRequests
                                apiBase={API_BASE}
                                token={token}
                                year={selectedYear}
                                isManager
                                refreshKey={calendarRefreshKey}
                                onChanged={handleVacationDataChanged}
                            />
                            <RequestsTable
                                isLoading={isLoading}
                                solicitudes={solicitudes}
                                filtros={filtros}
                                setFiltros={setFiltros}
                                isManager
                                setDecision={setDecision}
                                cancelOwnRequest={cancelOwnRequest}
                                year={selectedYear}
                                yearClosed={isSelectedYearClosed}
                            />
                        </div>
                    )}

                    {managerSection === 'empleados' && (
                        <div className="space-y-6">
                        <details className="vp-fold" open={!balance.configuracion.permitir_solicitudes}><summary>{copy('Participación y permisos de acceso','Participation and access')}</summary>
                        <VacationParticipantsPanel apiBase={API_BASE} token={token} onChanged={fetchData} />
                        </details>
                        <section id="rrhh-empleados" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5">
                        <h2 className="text-lg font-semibold text-slate-900"><TranslatedText>Consulta de vacaciones por empleado</TranslatedText></h2>
                        <p className="mt-1 text-sm text-slate-500">
                            <TranslatedText>RRHH puede revisar el resumen anual y el historial detallado de cada trabajador.</TranslatedText>
                        </p>
                        <p className="mt-1 text-xs text-slate-500"><TranslatedText>Empleados detectados:</TranslatedText> <strong>{employeesSummary.length}</strong> <TranslatedText>· Se incluyen aunque aún no tengan solicitudes.</TranslatedText></p>
                        <div className="mt-4 grid gap-3 md:grid-cols-[2fr_1fr]">
                            <select
                                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                                value={selectedEmployeeId}
                                onChange={(e) => setSelectedEmployeeId(e.target.value)}
                            >
                                <option value=""><TranslatedText>Selecciona un empleado</TranslatedText></option>
                                {employeesSummary.map((emp) => (
                                    <option key={emp.empleado_id} value={emp.empleado_id}>
                                        {emp.empleado_nombre || ptLabel("Empleado {p0}", {p0: (emp.empleado_id)})} · {emp.departamento || '—'} · {emp.role || 'user'}
                                    </option>
                                ))}
                            </select>
                            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                                <TranslatedText>Año analizado:</TranslatedText> <strong>{selectedYear}</strong>
                            </div>
                        </div>

                        {selectedEmployeeSummary ? (
                            <>
                                <div className={`mt-4 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm ${selectedEmployeeSummary.cupo_congelado ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-sky-200 bg-sky-50 text-sky-800'}`}>
                                    <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                                    <span>
                                        {selectedEmployeeSummary.cupo_congelado
                                            ? ptLabel("El cupo base de {p0} está fijado en {p1} días y queda protegido frente a cambios futuros de la ficha del usuario.", {p0: (selectedYear), p1: (Number(selectedEmployeeSummary.allowance || 0))})
                                            : ptLabel("El cupo de {p0} es provisional. Se fijará cuando RRHH abra el ejercicio o el empleado empiece a utilizarlo.", {p0: (selectedYear)})}
                                    </span>
                                </div>
                                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
                                    <LocalizedElement><MiniStat label="Cupo anual" value={Number(selectedEmployeeSummary.allowance || 24)} /></LocalizedElement>
                                    <LocalizedElement><MiniStat label="Disponibles" value={Number(selectedEmployeeSummary.dias_disponibles || 0)} /></LocalizedElement>
                                    <LocalizedElement><MiniStat label="Solicitudes" value={selectedEmployeeSummary.total_solicitudes || 0} /></LocalizedElement>
                                    <LocalizedElement><MiniStat label="Días aprobados" value={selectedEmployeeSummary.dias_aprobados || 0} /></LocalizedElement>
                                    <LocalizedElement><MiniStat label="Días pendientes" value={selectedEmployeeSummary.dias_pendientes || 0} /></LocalizedElement>
                                    <LocalizedElement><MiniStat label="Días rechazados" value={selectedEmployeeSummary.dias_rechazados || 0} /></LocalizedElement>
                                    <LocalizedElement><MiniStat label="Días cancelados" value={selectedEmployeeSummary.dias_cancelados || 0} /></LocalizedElement>
                                    <LocalizedElement><MiniStat label="Ajuste saldo" value={`${Number(selectedEmployeeSummary.dias_ajuste || 0) > 0 ? '+' : ''}${Number(selectedEmployeeSummary.dias_ajuste || 0)}`} /></LocalizedElement>
                                    {Number(selectedEmployeeSummary.dias_arrastre || 0) > 0 && <LocalizedElement><MiniStat label="Arrastre" value={`+${Number(selectedEmployeeSummary.dias_arrastre_disponibles || 0)}/${Number(selectedEmployeeSummary.dias_arrastre || 0)}`} /></LocalizedElement>}
                                </div>

                                <div className="mt-4 overflow-x-auto">
                                    <table className="min-w-full text-left text-sm">
                                        <thead className="text-xs uppercase tracking-wide text-slate-500">
                                            <tr>
                                                <th className="px-3 py-2"><TranslatedText>Rango</TranslatedText></th>
                                                <th className="px-3 py-2"><TranslatedText>Días</TranslatedText></th>
                                                <th className="px-3 py-2"><TranslatedText>Estado</TranslatedText></th>
                                                <th className="px-3 py-2"><TranslatedText>Motivo</TranslatedText></th>
                                                <th className="px-3 py-2"><TranslatedText>Comentario RRHH</TranslatedText></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {employeeTimelineLoading ? (
                                                <tr>
                                                    <td colSpan={5} className="px-3 py-8 text-center text-slate-500">
                                                        <TranslatedText>Cargando historial...</TranslatedText>
                                                    </td>
                                                </tr>
                                            ) : employeeTimeline.length === 0 ? (
                                                <tr>
                                                    <td colSpan={5} className="px-3 py-8 text-center text-slate-500">
                                                        <TranslatedText>No hay solicitudes para este empleado en el año seleccionado.</TranslatedText>
                                                    </td>
                                                </tr>
                                            ) : (
                                                employeeTimeline.map((row) => (
                                                    <tr key={row.id} className="border-t border-slate-100">
                                                        <td className="px-3 py-3">
                                                            {formatDate(row.fecha_inicio)} - {formatDate(row.fecha_fin)}
                                                        </td>
                                                        <td className="px-3 py-3">{row.dias_solicitados ?? 0}</td>
                                                        <td className="px-3 py-3">
                                                            <span
                                                                className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${statusStyles[row.estado] || 'bg-slate-100 text-slate-700 border-slate-200'
                                                                    }`}
                                                            >
                                                                {uiPt(row.estado)}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-3">{row.motivo || '—'}</td>
                                                        <td className="px-3 py-3">{row.comentario_rrhh || '—'}</td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        ) : (
                            <p className="mt-4 text-sm text-slate-500"><TranslatedText>Selecciona un empleado para consultar su estado de vacaciones.</TranslatedText></p>
                        )}

                        <VacationBalanceAdjustments
                            apiBase={API_BASE}
                            token={token}
                            employee={selectedEmployeeSummary}
                            year={selectedYear}
                            onChanged={fetchData}
                            disabled={isSelectedYearClosed}
                        />
                    </section>
                    </div>
                    )}

                    {managerSection === 'configuracion' && (
                        <div id="rrhh-reglas" className="scroll-mt-24 space-y-6">
                    <nav className="vp-nav" aria-label="Ajustes">
                        {Object.entries({year:copy('Apertura y normas','Year settings'),days:copy('Festivos','Holidays'),limits:copy('Cupos y bloqueos','Limits and blocks'),reports:copy('Informes e historial','Reports and logs')}).map(([key,title])=>
                            <button key={key} aria-pressed={settings===key} onClick={()=>setSettings(key)}>{uiPt(title)}</button>)}
                    </nav>
                    {settings==='year' && selectedYear!==2026 && <>
                    <VacationYearReadiness apiBase={API_BASE} token={token} year={selectedYear} refreshKey={calendarRefreshKey} />
                    <VacationYearSettings apiBase={API_BASE} token={token} year={selectedYear} onChanged={fetchData} />

                    </>}
                    {settings==='reports' && <>
                    <VacationExports apiBase={API_BASE} token={token} year={selectedYear} />
                    <VacationAuditLog apiBase={API_BASE} token={token} year={selectedYear} refreshKey={calendarRefreshKey} />

                    </>}
                    {settings==='limits' && <>
                    <CapacityRulesPanel apiBase={API_BASE} token={token} onChanged={fetchData} />

                    <section className="rounded-2xl border border-slate-200 bg-white p-5">
                        <h2 className="inline-flex items-center gap-2 text-lg font-semibold text-slate-900">
                            <LockKeyhole size={18} /> <TranslatedText>Semanas bloqueadas</TranslatedText>
                        </h2>
                        <p className="mt-1 text-sm text-slate-500">
                            <TranslatedText>Configura periodos en los que no se puedan solicitar vacaciones por departamento o para toda la empresa.</TranslatedText>
                        </p>

                        {isSelectedYearClosed && (
                            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-sm text-slate-600"><TranslatedText>El ejercicio</TranslatedText> {selectedYear} <TranslatedText>está cerrado. Los bloqueos quedan protegidos hasta reabrirlo.</TranslatedText></p>
                        )}

                        <fieldset disabled={isSelectedYearClosed} className="disabled:opacity-60">
                        <FairBlock year={selectedYear} departments={departmentOptions} blocks={blockedWeeks} onSave={saveBlock}/>
                        <h3 className="font-semibold">{"" + ptLabel("Bloqueo manual por fechas") + ""}</h3>
                        <form className="mt-4 grid gap-3 md:grid-cols-4" onSubmit={handleBlockedWeekSubmit}>
                            <select
                                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                                value={blockedWeekForm.departamento}
                                onChange={(e) => setBlockedWeekForm((p) => ({ ...p, departamento: e.target.value }))}
                            >
                                <option value=""><TranslatedText>Toda la empresa</TranslatedText></option>
                                {departmentOptions.map((department) => (
                                    <option key={department} value={department}>{department}</option>
                                ))}
                            </select>
                            <input
                                type="date"
                                required
                                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                                value={blockedWeekForm.fecha_inicio}
                                min={`${selectedYear}-01-01`}
                                max={`${selectedYear}-12-31`}
                                onChange={(e) => setBlockedWeekForm((p) => ({ ...p, fecha_inicio: e.target.value }))}
                            />
                            <input
                                type="date"
                                required
                                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                                value={blockedWeekForm.fecha_fin}
                                min={`${selectedYear}-01-01`}
                                max={`${selectedYear}-12-31`}
                                onChange={(e) => setBlockedWeekForm((p) => ({ ...p, fecha_fin: e.target.value }))}
                            />
                            <LocalizedElement><input
                                type="text"
                                placeholder="Motivo"
                                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                                value={blockedWeekForm.motivo}
                                onChange={(e) => setBlockedWeekForm((p) => ({ ...p, motivo: e.target.value }))}
                            /></LocalizedElement>
                            <button type="submit" className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white md:col-span-4">
                                <TranslatedText>Crear bloqueo</TranslatedText>
                            </button>
                        </form>
                        </fieldset>

                        <div className="mt-4 overflow-x-auto">
                            <table className="min-w-full text-left text-sm">
                                <thead className="text-xs uppercase tracking-wide text-slate-500">
                                    <tr>
                                        <th className="px-3 py-2"><TranslatedText>Departamento</TranslatedText></th>
                                        <th className="px-3 py-2"><TranslatedText>Rango</TranslatedText></th>
                                        <th className="px-3 py-2"><TranslatedText>Motivo</TranslatedText></th>
                                        <th className="px-3 py-2"><TranslatedText>Estado</TranslatedText></th>
                                        <th className="px-3 py-2"><TranslatedText>Acciones</TranslatedText></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {blockedWeeks.map((item) => (
                                        <tr key={item.id} className="border-t border-slate-100">
                                            <td className="px-3 py-3">{item.departamento || ptLabel("General")}</td>
                                            <td className="px-3 py-3">
                                                {formatDate(item.fecha_inicio)} - {formatDate(item.fecha_fin)}
                                            </td>
                                            <td className="px-3 py-3">{item.motivo || '—'}</td>
                                            <td className="px-3 py-3">{item.activa ? ptLabel("Activa") : ptLabel("Inactiva")}</td>
                                            <td className="px-3 py-3">
                                                <div className="flex gap-3 text-xs">
                                                    <button type="button" disabled={isSelectedYearClosed} className="underline disabled:cursor-not-allowed disabled:opacity-40" onClick={() => toggleBlockedWeek(item.id, !item.activa)}>
                                                        {item.activa ? ptLabel("Desactivar") : ptLabel("Activar")}
                                                    </button>
                                                    <button type="button" disabled={isSelectedYearClosed} className="text-rose-700 underline disabled:cursor-not-allowed disabled:opacity-40" onClick={() => deleteBlockedWeek(item.id)}>
                                                        <TranslatedText>Eliminar</TranslatedText>
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {blockedWeeks.length === 0 && (
                                <p className="px-3 py-8 text-center text-sm text-slate-500"><TranslatedText>No hay semanas bloqueadas configuradas.</TranslatedText></p>
                            )}
                        </div>
                    </section>
                    </>}
                    {settings==='days' && <>
                    <section className="rounded-2xl border border-slate-200 bg-white p-5">
                        <h2 className="text-lg font-semibold text-slate-900"><TranslatedText>Días no laborables (Montilla, Córdoba)</TranslatedText></h2>
                        <p className="mt-1 text-sm text-slate-500"><TranslatedText>Estos días se excluyen automáticamente del cálculo de días de vacaciones.</TranslatedText></p>

                        {isSelectedYearClosed && (
                            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-sm text-slate-600"><TranslatedText>El ejercicio</TranslatedText> {selectedYear} <TranslatedText>está cerrado. Los días no laborables quedan protegidos hasta reabrirlo.</TranslatedText></p>
                        )}

                        <fieldset disabled={isSelectedYearClosed} className="disabled:opacity-60">
                        <form className="mt-4 grid gap-3 md:grid-cols-4" onSubmit={handleNonWorkingDaySubmit}>
                            <input
                                type="date"
                                required
                                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                                value={nonWorkingDayForm.fecha}
                                min={`${selectedYear}-01-01`}
                                max={`${selectedYear}-12-31`}
                                onChange={(e) => setNonWorkingDayForm((p) => ({ ...p, fecha: e.target.value }))}
                            />
                            <LocalizedElement><input
                                type="text"
                                placeholder="Descripción"
                                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                                value={nonWorkingDayForm.descripcion}
                                onChange={(e) => setNonWorkingDayForm((p) => ({ ...p, descripcion: e.target.value }))}
                            /></LocalizedElement>
                            <LocalizedElement><input
                                type="text"
                                placeholder="Ámbito"
                                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                                value={nonWorkingDayForm.ambito}
                                onChange={(e) => setNonWorkingDayForm((p) => ({ ...p, ambito: e.target.value }))}
                            /></LocalizedElement>
                            <button type="submit" className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white">
                                <TranslatedText>Guardar día</TranslatedText>
                            </button>
                        </form>
                        </fieldset>

                        <div className="mt-4 overflow-x-auto">
                            <table className="min-w-full text-left text-sm">
                                <thead className="text-xs uppercase tracking-wide text-slate-500">
                                    <tr>
                                        <th className="px-3 py-2"><TranslatedText>Fecha</TranslatedText></th>
                                        <th className="px-3 py-2"><TranslatedText>Descripción</TranslatedText></th>
                                        <th className="px-3 py-2"><TranslatedText>Ámbito</TranslatedText></th>
                                        <th className="px-3 py-2"><TranslatedText>Estado</TranslatedText></th>
                                        <th className="px-3 py-2"><TranslatedText>Acciones</TranslatedText></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {nonWorkingDays.map((item) => (
                                        <tr key={item.id} className="border-t border-slate-100">
                                            <td className="px-3 py-3">{formatDate(item.fecha)}</td>
                                            <td className="px-3 py-3">{item.descripcion || '—'}</td>
                                            <td className="px-3 py-3">{item.ambito || ptLabel("General")}</td>
                                            <td className="px-3 py-3">{item.activa ? ptLabel("Activo") : ptLabel("Inactivo")}</td>
                                            <td className="px-3 py-3">
                                                <div className="flex gap-3 text-xs">
                                                    <button type="button" disabled={isSelectedYearClosed} className="underline disabled:cursor-not-allowed disabled:opacity-40" onClick={() => toggleNonWorkingDay(item.id, !item.activa)}>
                                                        {item.activa ? ptLabel("Desactivar") : ptLabel("Activar")}
                                                    </button>
                                                    <button type="button" disabled={isSelectedYearClosed} className="text-rose-700 underline disabled:cursor-not-allowed disabled:opacity-40" onClick={() => deleteNonWorkingDay(item.id)}>
                                                        <TranslatedText>Eliminar</TranslatedText>
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {nonWorkingDays.length === 0 && (
                                <p className="px-3 py-8 text-center text-sm text-slate-500"><TranslatedText>No hay días no laborables configurados.</TranslatedText></p>
                            )}
                        </div>
                    </section>
                    </>}
                    </div>
                    )}
                </div>
            )}

            {showGuide && (
                <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/30 p-4">
                    <div className="max-h-[90vh] overflow-y-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
                        <h3 className="text-lg font-semibold text-slate-900"><TranslatedText>Guía rápida de uso del módulo RRHH</TranslatedText></h3>
                        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600">
                            <li>{copy('En Empleados, comprueba quién participa y quién puede entrar. Revisa el filtro de personas sin departamento.','Review participation, access and missing departments under Employees.')}</li>
                            <li>{copy('En Configuración → Festivos, verifica las fechas de Montilla. Los días de empresa se gestionan en Apertura y normas.','Check holidays in Settings. Company days are in Year settings.')}</li>
                            <li>{copy('En Cupos y bloqueos, revisa cuántas personas pueden coincidir.','Review simultaneous leave limits and blocked periods.')}</li>
                            <li>{copy('En Apertura y normas, activa las solicitudes y guarda solo cuando quieras abrir el año. Se fijará el cupo de cada participante.','Enable requests and save only when ready to open. This locks in each allowance.')}</li>
                            <li>{copy('En Solicitudes, revisa las pendientes y los cambios. Para registrar una ausencia, despliega el formulario superior.','Review requests and changes. Expand the top form to add leave.')}</li>
                        </ol>
                        <div className="mt-4 flex justify-end">
                            <button type="button" onClick={() => setShowGuide(false)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
                                <TranslatedText>Cerrar guía</TranslatedText>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {decision.id && (
                <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/30 p-4">
                    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
                        <h3 className="text-lg font-semibold text-slate-900"><TranslatedText>Resolver solicitud #</TranslatedText>{decision.id}</h3>
                        <div className="mt-4 space-y-3">
                            <select
                                className="w-full rounded-xl border border-slate-200 px-3 py-2"
                                value={decision.estado}
                                onChange={(e) => setDecision((p) => ({ ...p, estado: e.target.value }))}
                            >
                                <option value="pendiente"><TranslatedText>Pendiente</TranslatedText></option>
                                <option value="aprobada"><TranslatedText>Aprobada</TranslatedText></option>
                                <option value="rechazada"><TranslatedText>Rechazada</TranslatedText></option>
                                <option value="cancelada"><TranslatedText>Cancelada por RRHH</TranslatedText></option>
                            </select>
                            <LocalizedElement><textarea
                                rows={3}
                                className="w-full rounded-xl border border-slate-200 px-3 py-2"
                                placeholder="Comentario RRHH"
                                value={decision.comentario_rrhh}
                                onChange={(e) => setDecision((p) => ({ ...p, comentario_rrhh: e.target.value }))}
                            /></LocalizedElement>
                            {decision.estado === 'aprobada' && (
                                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                                    <label className="flex items-center gap-2 text-sm font-semibold text-amber-800">
                                        <input
                                            type="checkbox"
                                            checked={Boolean(decision.forzar_excepcion)}
                                            onChange={(e) => setDecision((p) => ({ ...p, forzar_excepcion: e.target.checked }))}
                                        />
                                        <TranslatedText>Autorizar excepción de cupo si fuera necesaria</TranslatedText>
                                    </label>
                                    {decision.forzar_excepcion && (
                                        <LocalizedElement><input
                                            className="mt-2 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm"
                                            placeholder="Motivo obligatorio de la excepción"
                                            value={decision.motivo_excepcion || ''}
                                            onChange={(e) => setDecision((p) => ({ ...p, motivo_excepcion: e.target.value }))}
                                        /></LocalizedElement>
                                    )}
                                    <p className="mt-2 text-xs leading-5 text-amber-700">
                                        <TranslatedText>Solo permite superar límites de cobertura. Nunca omite bloqueos, saldo insuficiente ni el cierre del ejercicio.</TranslatedText>
                                    </p>
                                </div>
                            )}
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setDecision({ id: null, estado: 'aprobada', comentario_rrhh: '', forzar_excepcion: false, motivo_excepcion: '' })}
                                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                                >
                                    <TranslatedText>Cerrar</TranslatedText>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDecision}
                                    className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white"
                                >
                                    <TranslatedText>Guardar</TranslatedText>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {changeRequest.item && (
                <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/30 p-4">
                    <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
                        <h3 className="text-lg font-semibold text-slate-900"><TranslatedText>Cambiar vacaciones aprobadas</TranslatedText></h3>
                        <p className="mt-1 text-sm text-slate-500">
                            <TranslatedText>Vacaciones actuales:</TranslatedText> {formatDate(changeRequest.item.fecha_inicio)} - {formatDate(changeRequest.item.fecha_fin)}
                        </p>
                        <div className="mt-4 space-y-3">
                            <label className="block">
                                <span className="mb-1 block text-sm font-medium text-slate-700"><TranslatedText>Qué necesitas</TranslatedText></span>
                                <select
                                    value={changeRequest.tipo}
                                    onChange={(e) => setChangeRequest((p) => ({ ...p, tipo: e.target.value }))}
                                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                                >
                                    <option value="modificacion"><TranslatedText>Cambiar las fechas</TranslatedText></option>
                                    <option value="cancelacion"><TranslatedText>Cancelar estas vacaciones</TranslatedText></option>
                                </select>
                            </label>
                            {changeRequest.tipo === 'modificacion' && (
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <label><span className="mb-1 block text-sm font-medium text-slate-700"><TranslatedText>Nuevo inicio</TranslatedText></span><input type="date" min={`${selectedYear}-01-01`} max={`${selectedYear}-12-31`} value={changeRequest.fecha_inicio_nueva} onChange={(e) => { const value = e.target.value; if (value && isWeekendDate(value)) { setError(translateCurrent('El nuevo inicio debe ser de lunes a viernes.')); setChangeRequest((p) => ({ ...p, fecha_inicio_nueva: '' })); return; } setError(''); setChangeRequest((p) => ({ ...p, fecha_inicio_nueva: value })); }} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" /></label>
                                    <label><span className="mb-1 block text-sm font-medium text-slate-700"><TranslatedText>Nuevo fin</TranslatedText></span><input type="date" min={`${selectedYear}-01-01`} max={`${selectedYear}-12-31`} value={changeRequest.fecha_fin_nueva} onChange={(e) => { const value = e.target.value; if (value && isWeekendDate(value)) { setError(translateCurrent('El nuevo fin debe ser de lunes a viernes.')); setChangeRequest((p) => ({ ...p, fecha_fin_nueva: '' })); return; } setError(''); setChangeRequest((p) => ({ ...p, fecha_fin_nueva: value })); }} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" /></label>
                                </div>
                            )}
                            <label className="block">
                                <span className="mb-1 block text-sm font-medium text-slate-700"><TranslatedText>Motivo</TranslatedText></span>
                                <LocalizedElement><textarea rows={3} value={changeRequest.motivo} onChange={(e) => setChangeRequest((p) => ({ ...p, motivo: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Explica brevemente por qué necesitas el cambio." /></LocalizedElement>
                            </label>
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setChangeRequest({ item: null, tipo: 'modificacion', fecha_inicio_nueva: '', fecha_fin_nueva: '', motivo: '' })} className="rounded-xl border border-slate-200 px-3 py-2 text-sm"><TranslatedText>Cerrar</TranslatedText></button>
                                <button type="button" onClick={submitChangeRequest} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"><TranslatedText>Enviar a RRHH</TranslatedText></button>
                            </div>
                        </div>
                    </div>
                </div>
            )}


        </PageShell>
    );
}

function ManagerSectionButton({ icon, label, active, onClick }) {
    const uiPt = useUiPortuguese();
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${active ? 'bg-slate-900 text-white shadow-sm' : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
        >
            {icon}
            <span>{uiPt(label)}</span>
        </button>
    );
}
function RequestsTable({ isLoading, solicitudes, filtros, setFiltros, isManager, setDecision, cancelOwnRequest, requestApprovedChange, year, yearClosed = false, sectionId }) {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
    return (
        <section id={sectionId} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="grid gap-2 border-b border-slate-100 pb-4 sm:grid-cols-3">
                <select
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    aria-label="Estado" value={filtros.estado}
                    onChange={(e) => setFiltros((p) => ({ ...p, estado: e.target.value }))}
                >
                    <option value=""><TranslatedText>Todos</TranslatedText></option>
                    <option value="pendiente"><TranslatedText>Pendiente</TranslatedText></option>
                    <option value="aprobada"><TranslatedText>Aprobada</TranslatedText></option>
                    <option value="rechazada"><TranslatedText>Rechazada</TranslatedText></option>
                    <option value="cancelada"><TranslatedText>Cancelada</TranslatedText></option>
                </select>
                <input
                    type="month"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    aria-label={ptLabel("Mes")} value={filtros.month}
                    min={year ? `${year}-01` : undefined}
                    max={year ? `${year}-12` : undefined}
                    onChange={(e) => setFiltros((p) => ({ ...p, month: e.target.value }))}
                />
                {isManager && (
                    <LocalizedElement><input
                        type="text"
                        placeholder="Filtrar por empleado"
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                        aria-label="Empleado" value={filtros.empleado}
                        onChange={(e) => setFiltros((p) => ({ ...p, empleado: e.target.value }))}
                    /></LocalizedElement>
                )}
            </div>

            {isLoading ? (
                <div className="py-10 text-center text-sm text-slate-500"><TranslatedText>Cargando solicitudes...</TranslatedText></div>
            ) : (
                <div className="mt-4 overflow-x-auto">
                    <table className="min-w-full text-left text-sm">
                        <thead className="text-xs uppercase tracking-wide text-slate-500">
                            <tr>
                                <th className="px-3 py-2"><TranslatedText>Empleado</TranslatedText></th>
                                <th className="px-3 py-2"><TranslatedText>Rango</TranslatedText></th>
                                <th className="px-3 py-2"><TranslatedText>Días</TranslatedText></th>
                                <th className="px-3 py-2"><TranslatedText>Estado</TranslatedText></th>
                                <th className="px-3 py-2"><TranslatedText>Comentario</TranslatedText></th>
                                <th className="px-3 py-2"><TranslatedText>Acciones</TranslatedText></th>
                            </tr>
                        </thead>
                        <tbody>
                            {solicitudes.map((item) => (
                                <tr key={item.id} className="border-t border-slate-100 align-top">
                                    <td className="px-3 py-3">
                                        <p className="font-medium text-slate-800">{item.empleado_nombre || ptLabel("Sin nombre")}</p>
                                        <p className="text-xs text-slate-500">{item.departamento || '—'}</p>
                                    </td>
                                    <td className="px-3 py-3 text-slate-600">
                                        {formatDate(item.fecha_inicio)} - {formatDate(item.fecha_fin)}
                                    </td>
                                    <td className="px-3 py-3 font-semibold text-slate-700">{item.dias_solicitados ?? 0}</td>
                                    <td className="px-3 py-3">
                                        <span
                                            className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${statusStyles[item.estado] || 'bg-slate-100 text-slate-700 border-slate-200'
                                                }`}
                                        >
                                            {uiPt(item.estado) || ptLabel("pendiente")}
                                        </span>
                                    </td>
                                    <td className="px-3 py-3 text-slate-500">{item.comentario_rrhh || '—'}</td>
                                    <td className="px-3 py-3">
                                        {isManager ? (
                                            item.estado !== 'cancelada' && (yearClosed ? (
                                                <span className="text-xs font-medium text-slate-400"><TranslatedText>Ejercicio cerrado</TranslatedText></span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setDecision({
                                                            id: item.id,
                                                            estado: item.estado || 'pendiente',
                                                            comentario_rrhh: item.comentario_rrhh || '',
                                                            forzar_excepcion: false,
                                                            motivo_excepcion: ''
                                                        })
                                                    }
                                                    className="text-xs font-medium text-slate-700 underline"
                                                >
                                                    <TranslatedText>Gestionar</TranslatedText>
                                                </button>
                                            ))
                                        ) : yearClosed ? (
                                            ['pendiente', 'aprobada'].includes(item.estado) ? <span className="text-xs font-medium text-slate-400"><TranslatedText>Ejercicio cerrado</TranslatedText></span> : null
                                        ) : item.estado === 'pendiente' ? (
                                            <button
                                                type="button"
                                                onClick={() => cancelOwnRequest(item.id)}
                                                className="text-xs font-medium text-rose-700 underline"
                                            >
                                                <TranslatedText>Cancelar</TranslatedText>
                                            </button>
                                        ) : item.estado === 'aprobada' && requestApprovedChange ? (
                                            <button
                                                type="button"
                                                onClick={() => requestApprovedChange(item)}
                                                className="text-xs font-medium text-sky-700 underline"
                                            >
                                                <TranslatedText>Solicitar cambio</TranslatedText>
                                            </button>
                                        ) : null}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {solicitudes.length === 0 && (
                        <p className="px-3 py-8 text-center text-sm text-slate-500"><TranslatedText>No hay solicitudes para los filtros seleccionados.</TranslatedText></p>
                    )}
                </div>
            )}
        </section>
    );
}

function Field({ label, children }) {
    const uiPt = useUiPortuguese();
    return (
        <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">{uiPt(label)}</span>
            {children}
        </label>
    );
}

function MiniStat({ label, value }) {
    const uiPt = useUiPortuguese();
    return (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-xs uppercase tracking-wide text-slate-500">{uiPt(label)}</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
        </div>
    );
}


class VacacionesErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, message: '' };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true, message: error?.message || 'Error inesperado en Vacaciones' };
    }

    componentDidCatch(error) {
        console.error('Error renderizando módulo de vacaciones:', error);
    }

    render() {
        if (this.state.hasError) {
            return (
                <PageShell maxWidth="max-w-5xl">
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6">
                        <h2 className="text-xl font-semibold text-rose-800"><TranslatedText>No se pudo cargar el módulo de vacaciones</TranslatedText></h2>
                        <p className="mt-2 text-sm text-rose-700">{this.state.message}</p>
                        <p className="mt-2 text-sm text-rose-700"><TranslatedText>Recarga la página. Si persiste, revisa API y datos de usuario.</TranslatedText></p>
                    </div>
                </PageShell>
            );
        }

        return this.props.children;
    }
}

function RecursosHumanos() {
    const uiPt = useUiPortuguese();
    const { loading, canAccess, participates, isManager, error } = useVacationModuleAccess();

    if (loading) {
        return (
            <PageShell maxWidth="max-w-5xl">
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
                    <RefreshCw size={24} className="mx-auto animate-spin text-slate-400" />
                    <p className="mt-3 text-sm text-slate-500"><TranslatedText>Comprobando acceso al módulo de vacaciones…</TranslatedText></p>
                </div>
            </PageShell>
        );
    }

    if (!canAccess) {
        return (
            <PageShell maxWidth="max-w-5xl">
                <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                    <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-600">
                        <LockKeyhole size={25} />
                    </div>
                    <h1 className="mt-4 text-xl font-semibold text-slate-900"><TranslatedText>Vacaciones no está habilitado para tu usuario</TranslatedText></h1>
                    <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">
                        <TranslatedText>El acceso a este módulo se configura individualmente desde Recursos Humanos. Contacta con un administrador si necesitas solicitar o consultar vacaciones.</TranslatedText>
                    </p>
                    {error && <p className="mx-auto mt-3 max-w-xl text-xs text-amber-700">{uiPt(error)}</p>}
                </div>
            </PageShell>
        );
    }

    if (!isManager && !participates) {
        return (
            <PageShell maxWidth="max-w-5xl">
                <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                    <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-sky-50 text-sky-700">
                        <UserCircle2 size={25} />
                    </div>
                    <h1 className="mt-4 text-xl font-semibold text-slate-900"><TranslatedText>Tu usuario no participa actualmente en Vacaciones</TranslatedText></h1>
                    <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">
                        <TranslatedText>Puedes tener acceso habilitado al módulo, pero RRHH te ha excluido de los saldos, cupos y solicitudes de vacaciones. Contacta con RRHH si necesitas que te incluyan.</TranslatedText>
                    </p>
                </div>
            </PageShell>
        );
    }

    return (
        <VacacionesErrorBoundary>
            <RecursosHumanosContent />
        </VacacionesErrorBoundary>
    );
}

export default RecursosHumanos;