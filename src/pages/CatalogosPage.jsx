import { localeNumberFormatter } from '../i18n/locale.js';
import { usePortugueseLabel as useUiPortuguese } from "../i18n/LanguageContext.jsx";
import { useLanguage, usePortugueseLabel } from '../i18n/LanguageContext.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive, ArrowRight, BookOpen, Boxes, CheckCircle2, Download, Factory, HelpCircle,
  Info, PackageCheck, PackageX, RefreshCw, Search, SlidersHorizontal, Truck, X,
} from 'lucide-react';
import { useAuthContext } from '../Auth/AuthContext.jsx';
import { userCanAccessRoute } from '../utils/roleAccessConfig.js';
import PageShell from '../common/PageShell.jsx';
import PageHeader from '../common/PageHeader.jsx';
import EmptyState from '../common/EmptyState.jsx';
import { QueryLoading, QueryError } from '../common/QueryState.jsx';
import { assertReportFile } from '../utils/reportDownload.js';
import TranslatedText from '../i18n/TranslatedText.jsx';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const CATEGORIES = [
  { value: 'todos', label: 'Todos los tipos', icon: Boxes },
  { value: 'libros', label: 'Libros', icon: BookOpen },
  { value: 'perchas', label: 'Perchas', icon: Archive },
  { value: 'carre', label: 'Carré Game', icon: PackageCheck },
];
// Códigos internos del ERP; al usuario solo se le muestran nombres de marca.
const BRAND_OPTIONS = [
  { value: 'ARE', label: 'Arena' },
  { value: 'BAS', label: 'Bassari' },
  { value: 'HAR', label: 'Harbour' },
  { value: 'FLA', label: 'Flamenco' },
  { value: 'CJM', label: 'CJM' },
];
const brandLabel = (value) => BRAND_OPTIONS.find(({ value: code }) =>
  code === String(value || '').trim().toUpperCase()
)?.label || value;
const STATUS = [
  { value: 'todos', label: 'Cualquier estado' },
  { value: 'disponibles', label: 'Con stock' },
  { value: 'sin-stock', label: 'Sin stock' },
  { value: 'fabricacion', label: 'Por fabricar' },
  { value: 'servir', label: 'Por servir' },
  { value: 'recepcion', label: 'Por recibir' },
  { value: 'obsoletos', label: 'Obsoletos' },
];
const numberFormat = localeNumberFormatter({ maximumFractionDigits: 2 });
const fmt = (value) => Number.isFinite(Number(value)) ? numberFormat.format(Number(value)) : '—';
const categoryLabel = (categoria) => CATEGORIES.find(({ value }) => value === categoria)?.label || 'Catálogo';
const initialStats = { total: 0, disponibles: 0, sin_stock: 0, sin_datos: 0, fabricacion: 0, servir: 0, recepcion: 0, obsoletos: 0 };

function StatusBadge({ item }) {
    const ptLabel = usePortugueseLabel();
  if (!item.stock_registrado) {
    return <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-200">{"" + ptLabel("Sin datos de stock") + ""}</span>;
  }
  if (Number(item.stockactual) > 0) {
    return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"><CheckCircle2 size={13} />{" " + ptLabel("Disponible") + ""}</span>;
  }
  return <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-800 dark:bg-rose-950 dark:text-rose-200"><PackageX size={13} />{" " + ptLabel("Sin existencias") + ""}</span>;
}

function Quantity({ icon: Icon, label, value, note, emphasis = false }) {
    const uiPt = useUiPortuguese();
  return (
    <div className={`cjm-catalog-quantity min-w-0 rounded-xl p-3 ${emphasis ? 'bg-[var(--cjm-primary-soft)]' : 'bg-[var(--cjm-surface-muted)]'}`}>
      <div className="flex items-center gap-1.5 text-xs text-[var(--cjm-muted)]"><Icon size={15} aria-hidden="true" />{uiPt(label)}</div>
      <p className={`mt-1 text-xl font-extrabold tabular-nums ${emphasis ? 'text-[var(--cjm-primary-deep)]' : 'app-text'}`}>{value === null || value === undefined ? '—' : fmt(value)}</p>
      {note && <p className="mt-1 text-[11px] text-[var(--cjm-muted)]">{uiPt(note)}</p>}
    </div>
  );
}

function CatalogCard({ item, canViewStock }) {
    const ptLabel = usePortugueseLabel();
  return (
    <article className="cjm-catalog-card flex min-w-0 flex-col rounded-2xl border border-[var(--cjm-border)] bg-[var(--cjm-surface)] p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-lg bg-[var(--cjm-primary-soft)] px-2 py-1 text-[11px] font-bold text-[var(--cjm-primary-deep)]">{ptLabel(categoryLabel(item.categoria))}</span>
        <StatusBadge item={item} />
        {item.obsoleto && <span title={ptLabel("No se volverá a fabricar al agotarse, salvo petición expresa")} className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">Obsoleto</span>}
      </div>
      <h3 className="mt-3 min-h-10 break-words text-base font-bold leading-snug app-text">{item.desprodu || item.codprodu}</h3>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--cjm-muted)]">
        <span className="font-mono font-semibold">{item.codprodu}</span>
        {item.codmarca && <span>Marca: {brandLabel(item.codmarca)}</span>}
        {item.coleccion && <span className="truncate" title={item.coleccion}>{item.coleccion}</span>}
      </div>
      <div className="cjm-catalog-quantities mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Quantity icon={Boxes} label={ptLabel("En stock")} value={item.stock_registrado ? item.stockactual : null} emphasis />
        <Quantity icon={Factory} label="Por fabricar" value={item.fabricacion_registrada ? item.canpenfabri : null} />
        <Quantity icon={PackageCheck} label={ptLabel("Por servir")} value={item.stock_registrado ? item.canpenservir : null} />
        <Quantity icon={Truck} label={ptLabel("Por recibir")} value={item.stock_registrado ? item.canpenrecib : null} />
      </div>
      {item.obsoleto && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"><strong>Obsoleto:</strong>{" " + ptLabel("se agotará el stock existente y no se volverá a fabricar, salvo petición expresa.") + ""}</p>}
      <div className="mt-auto pt-4">
        {canViewStock ? (
          <Link to={`/stock?buscar=${encodeURIComponent(item.codprodu)}`} className="cjm-catalog-stock-link inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--cjm-primary-deep)] hover:underline">{"" + ptLabel("Ver producto en Stock") + " "}<ArrowRight size={16} /></Link>
        ) : <span className="text-xs text-[var(--cjm-muted)]">{"" + ptLabel("Consulta de catálogo · Solo lectura") + ""}</span>}
      </div>
    </article>
  );
}

function Summary({ icon: Icon, label, value, onClick, active }) {
    const uiPt = useUiPortuguese();
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={`cjm-catalog-summary flex min-w-0 items-center gap-3 rounded-2xl border p-3 text-left transition-colors hover:border-[var(--cjm-primary-border)] sm:p-4 ${active ? 'border-[var(--cjm-primary-border)] bg-[var(--cjm-primary-soft)]' : 'border-[var(--cjm-border)] bg-[var(--cjm-surface)]'}`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--cjm-primary-soft)] text-[var(--cjm-primary-deep)]"><Icon size={19} /></span>
      <span className="min-w-0"><span className="block text-xs text-[var(--cjm-muted)]">{uiPt(label)}</span><span className="block text-xl font-extrabold tabular-nums app-text">{value == null ? '—' : fmt(value)}</span></span>
    </button>
  );
}

export default function CatalogosPage() {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
  const { language } = useLanguage();
  const { token, user } = useAuthContext();
  const [tipo, setTipo] = useState('todos');
  const [estado, setEstado] = useState('todos');
  const [marca, setMarca] = useState('');
  const [buscar, setBuscar] = useState('');
  const [busquedaAplicada, setBusquedaAplicada] = useState('');
  const [pagina, setPagina] = useState(1);
  const [recarga, setRecarga] = useState(0);
  const [result, setResult] = useState({ articulos: [], estadisticas: initialStats, marcas: [], porPagina: 24 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showExport, setShowExport] = useState(false);
  const [exportTipo, setExportTipo] = useState('todos');
  const [incluirObsoletos, setIncluirObsoletos] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportRequest = useRef(null);
  useEffect(() => {
    setExporting(false);
    return () => { exportRequest.current?.abort(); exportRequest.current = null; };
  }, [token]);
  const canViewStock = userCanAccessRoute(String(user?.role || '').toLowerCase(), '/stock', user?.route_access);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setBusquedaAplicada(buscar.trim());
      setPagina(1);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [buscar]);

  const refresh = useCallback(() => setRecarga((previous) => previous + 1), []);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ tipo, estado, marca, buscar: busquedaAplicada, pagina: String(pagina) });
    setLoading(true);
    setError('');
    fetch(`${API_BASE}/api/catalogos?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(response.status === 403 ? 'No tienes permiso para consultar Catálogos.' : 'No se han podido cargar los catálogos.');
        }
        const payload = await response.json();
        if (!payload || !Array.isArray(payload.articulos) || !payload.estadisticas || typeof payload.estadisticas !== 'object') throw new Error('Respuesta inválida');
        return payload;
      })
      .then((payload) => { if (!controller.signal.aborted) setResult(payload); })
      .catch((reason) => { if (!controller.signal.aborted) setError(reason.message === 'No tienes permiso para consultar Catálogos.' ? reason.message : 'No se han podido cargar los catálogos.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, tipo, estado, marca, busquedaAplicada, pagina, recarga]);

  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 90000);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [refresh]);

  const openExport = () => {
    if (!showExport) {
      setExportTipo(tipo);
      setIncluirObsoletos(estado === 'obsoletos');
      setExportError('');
    }
    setShowExport((previous) => !previous);
  };

  const exportarExcel = async () => {
    if (exportRequest.current || !token) return;
    if (estado === 'obsoletos' && !incluirObsoletos) {
      setExportError('Tienes activo el filtro «Obsoletos». Marca «Incluir obsoletos» o cambia ese filtro.');
      return;
    }
    const controller = new AbortController();
    exportRequest.current = controller;
    setExporting(true);
    setExportError('');
    try {
      const params = new URLSearchParams({
        tipo: exportTipo,
        marca,
        estado,
        buscar: buscar.trim(),
        incluirObsoletos: incluirObsoletos ? '1' : '0',
        language,
      });
      const response = await fetch(`${API_BASE}/api/catalogos/exportar?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(response.status === 403
          ? 'No tienes permiso para exportar los catálogos.'
          : payload.message || 'No se ha podido generar el archivo Excel.');
      }
      const blob = await response.blob();
      await assertReportFile(blob, 'xlsx');
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `catalogos_${exportTipo === 'todos' ? 'completo' : exportTipo}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (reason) {
      if (!controller.signal.aborted) setExportError(reason.message || 'No se ha podido completar la exportación.');
    } finally {
      if (exportRequest.current === controller) {
        exportRequest.current = null;
        setExporting(false);
      }
    }
  };

  const stats = result.estadisticas || initialStats;
  const articulos = result.articulos || [];
  const totalPaginas = Math.max(1, Math.ceil(Number(stats.total || 0) / (result.porPagina || 24)));
  const changeStatus = (value) => { setEstado((old) => old === value ? 'todos' : value); setPagina(1); };
  const clearFilters = () => { setTipo('todos'); setEstado('todos'); setMarca(''); setBuscar(''); setBusquedaAplicada(''); setPagina(1); };

  return (
    <PageShell maxWidth="max-w-7xl" className="cjm-catalogos">
      <PageHeader eyebrow="Productos · Inventario de muestrarios" title="Catálogos" icon={BookOpen}
        description={ptLabel("Libros, perchas y Carré Game. Consulta el stock, lo que hay por fabricar, por servir y por recibir.")}
        actions={<div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={openExport} aria-expanded={showExport} aria-controls="catalogos-export-panel" className="inline-flex items-center gap-2 rounded-xl bg-[var(--cjm-primary)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"><Download size={16} />{" " + ptLabel("Exportar Excel") + ""}</button>
          <button type="button" onClick={refresh} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[var(--cjm-border)] bg-[var(--cjm-surface)] px-4 py-2.5 text-sm font-semibold app-text hover:bg-[var(--cjm-surface-muted)] disabled:opacity-50"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} />{" " + ptLabel("Actualizar") + ""}</button>
        </div>}
      />


      {showExport && (
        <section id="catalogos-export-panel" aria-label={ptLabel("Opciones de exportación de catálogos")} className="mb-5 rounded-2xl border border-[var(--cjm-primary-border)] bg-[var(--cjm-surface)] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold app-text"><Download size={19} />{" " + ptLabel("Exportar catálogo a Excel") + ""}</h2>
              <p className="mt-1 text-sm text-[var(--cjm-muted)]">{"" + ptLabel("Descarga todos los artículos que cumplan los filtros, no solo los de la página visible.") + ""}</p>
            </div>
            <button type="button" onClick={() => setShowExport(false)} disabled={exporting} aria-label={ptLabel("Cerrar exportación")} className="rounded-lg p-2 text-[var(--cjm-muted)] hover:bg-[var(--cjm-surface-muted)] disabled:opacity-50"><X size={19} /></button>
          </div>
          <div className="mt-4 grid grid-cols-1 items-end gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold app-text">{"" + ptLabel("Qué productos exportar") + ""}</span>
              <select value={exportTipo} onChange={(event) => { setExportTipo(event.target.value); setExportError(''); }} disabled={exporting} className="cjm-input w-full rounded-xl px-3 py-2.5 text-sm">
                <option value="todos">{"" + ptLabel("Todos los tipos") + ""}</option>
                <option value="libros">{"" + ptLabel("Solo Libros") + ""}</option>
                <option value="carre">{"" + ptLabel("Solo Carré Game") + ""}</option>
                <option value="perchas">{"" + ptLabel("Solo Perchas") + ""}</option>
              </select>
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-[var(--cjm-surface-muted)] px-4 py-2.5 text-sm font-semibold app-text">
              <input type="checkbox" checked={incluirObsoletos} onChange={(event) => { setIncluirObsoletos(event.target.checked); setExportError(''); }} disabled={exporting} className="h-4 w-4 accent-[var(--cjm-primary)]" />{"" + ptLabel("Incluir artículos obsoletos") + " "}</label>
          </div>
          <p className="mt-3 text-xs leading-5 text-[var(--cjm-muted)]">{"" + ptLabel("Se respetan también los filtros de la pantalla:") + " "}<strong>marca</strong> ({marca ? brandLabel(marca) : ptLabel('todas')}), <strong>estado</strong> ({uiPt(STATUS.find((entry) => entry.value === estado)?.label) || ptLabel('todos')}{uiPt(") y ")}<strong>{"" + ptLabel("búsqueda") + ""}</strong> ({buscar.trim() || ptLabel("sin filtro")}{"" + ptLabel("). El tipo se elige arriba de forma independiente.") + ""}</p>
          <p className="mt-1 text-xs text-[var(--cjm-muted)]">{"" + ptLabel("El archivo tendrá solo dos hojas: «Resumen» y «Todos». La hoja «Todos» incluirá los artículos del tipo elegido y únicamente cinco columnas: referencia, descripción, stock, por servir y por fabricar.") + ""}</p>
          {exportError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{ptLabel(exportError)}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={exportarExcel} disabled={exporting || !token || (estado === 'obsoletos' && !incluirObsoletos)} className="inline-flex items-center gap-2 rounded-xl bg-[var(--cjm-primary)] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
              {exporting ? <RefreshCw size={17} className="animate-spin" /> : <Download size={17} />}
              {exporting ? ptLabel("Preparando archivo…") : ptLabel("Descargar Excel (.xlsx)")}
            </button>
            <span className="text-xs text-[var(--cjm-muted)]">{"" + ptLabel("Columnas: referencia, descripción, stock, por servir y por fabricar. Solo lectura.") + ""}</span>
          </div>
          {estado === 'obsoletos' && !incluirObsoletos && <p className="mt-2 text-xs text-amber-700 dark:text-amber-200">{"" + ptLabel("El filtro de estado está en «Obsoletos». Marca «Incluir artículos obsoletos» para poder exportar esos resultados.") + ""}</p>}
        </section>
      )}

      <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
        <div className="flex gap-2"><Info size={19} className="mt-0.5 shrink-0" /><p><strong>{"" + ptLabel("¿Qué significa obsoleto?") + ""}</strong>{" " + ptLabel("Es un artículo que ya no se fabricará. Puedes utilizar las existencias que queden, pero cuando llegue a 0 no se volverá a fabricar,") + " "}<strong>{"" + ptLabel("salvo petición expresa") + ""}</strong>.</p></div>
      </div>

      <div className="cjm-catalog-summaries mb-6 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Summary icon={Boxes} label={ptLabel("Artículos")} value={error || loading ? null : stats.total} onClick={() => changeStatus('todos')} active={estado === 'todos'} />
        <Summary icon={CheckCircle2} label={ptLabel("Con stock")} value={error || loading ? null : stats.disponibles} onClick={() => changeStatus('disponibles')} active={estado === 'disponibles'} />
        <Summary icon={Factory} label="Por fabricar" value={error || loading ? null : stats.fabricacion} onClick={() => changeStatus('fabricacion')} active={estado === 'fabricacion'} />
        <Summary icon={PackageCheck} label={ptLabel("Por servir")} value={error || loading ? null : stats.servir} onClick={() => changeStatus('servir')} active={estado === 'servir'} />
      </div>

      <div className="cjm-catalog-toolbar mb-5 rounded-2xl border border-[var(--cjm-border)] bg-[var(--cjm-surface)] p-3 sm:p-4">
        <div className="mb-2 text-sm font-bold app-text" id="catalogos-tipo-label">{"" + ptLabel("Filtrar fichas por tipo de artículo") + ""}</div>
        <div className="cjm-catalog-categories flex flex-wrap gap-2" role="group" aria-labelledby="catalogos-tipo-label">
          {CATEGORIES.map(({ value, label, icon: Icon }) => (
            <button key={value} type="button" onClick={() => { setTipo(value); setPagina(1); }} aria-pressed={tipo === value}
              className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition ${tipo === value ? 'bg-[var(--cjm-primary)] text-white' : 'bg-[var(--cjm-surface-muted)] app-text hover:bg-[var(--cjm-primary-soft)]'}`}>
              <Icon size={17} />{uiPt(label)}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-[var(--cjm-muted)]">{"" + ptLabel("Solo se muestran libros, perchas y Carré Game.") + ""}</p>
        <div className="cjm-catalog-filter-grid mt-4 grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_180px_220px]">
          <label className="relative block">
            <span className="sr-only">{"" + ptLabel("Buscar artículo por descripción, código o colección") + ""}</span>
            <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--cjm-muted)]" />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder={ptLabel("Buscar libro, percha, referencia…")} maxLength={120} aria-label={ptLabel("Buscar artículo por descripción, código o colección")}
              className="cjm-input w-full rounded-xl py-2.5 pl-10 pr-9 text-sm" />
            {buscar && <button type="button" aria-label={ptLabel("Limpiar búsqueda")} onClick={() => setBuscar('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--cjm-muted)]"><X size={17}/></button>}
          </label>
          <label className="block"><span className="sr-only">Filtrar por marca</span><select aria-label="Filtrar por marca" className="cjm-input w-full rounded-xl px-3 py-2.5 text-sm" value={marca} onChange={(e) => { setMarca(e.target.value); setPagina(1); }}><option value="">{"" + ptLabel("Todas las marcas") + ""}</option>{BRAND_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{uiPt(label)}</option>)}</select></label>
          <label className="relative block"><SlidersHorizontal size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--cjm-muted)]"/><span className="sr-only">{"" + ptLabel("Filtrar por disponibilidad") + ""}</span><select aria-label={ptLabel("Filtrar por disponibilidad")} className="cjm-input w-full rounded-xl py-2.5 pl-9 pr-3 text-sm" value={estado} onChange={(e) => { setEstado(e.target.value); setPagina(1); }}>{STATUS.map((value) => <option key={value.value} value={value.value}>{ptLabel(value.label)}</option>)}</select></label>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--cjm-muted)]" aria-live="polite"><strong className="app-text">{error || loading ? '—' : fmt(stats.total)}</strong>{" " + ptLabel("artículos") + " "}{loading ? ptLabel("· Actualizando…") : ''}{" " + ptLabel("· Stock: almacén 00 · Fabricación: todos los almacenes") + ""}</p>
        <div className="flex items-center gap-3">
          {!error && !loading && stats.obsoletos > 0 && <button type="button" onClick={() => changeStatus('obsoletos')} className="text-xs font-semibold text-amber-700 hover:underline dark:text-amber-200">{fmt(stats.obsoletos)} obsoletos</button>}
          {(tipo !== 'todos' || estado !== 'todos' || marca || buscar) && <button type="button" onClick={clearFilters} className="text-xs font-semibold text-[var(--cjm-primary-deep)] hover:underline">{"" + ptLabel("Limpiar filtros") + ""}</button>}
        </div>
      </div>

      {error && <QueryError message={uiPt(error)} onRetry={refresh} busy={loading} />}

      {!error && !loading && articulos.length === 0 && <EmptyState icon={Search} title={<TranslatedText>No hay artículos con estos filtros</TranslatedText>} description={<TranslatedText>Prueba a buscar otro nombre o mostrar todas las categorías.</TranslatedText>} action={<button type="button" onClick={clearFilters} className="cjm-primary-button"><TranslatedText>Ver todos los catálogos</TranslatedText></button>} />}

      {(!error && (articulos.length > 0 || loading)) && (
        <div className={`cjm-catalog-results grid grid-cols-1 gap-3 xl:grid-cols-2 ${loading ? 'opacity-60' : ''}`} aria-busy={loading && articulos.length > 0}>
          {loading && articulos.length === 0 ? <div className="col-span-full"><QueryLoading message={uiPt("Consultando los catálogos…")} /></div> : articulos.map((item) => <CatalogCard key={item.codprodu} item={item} canViewStock={canViewStock} />)}
        </div>
      )}

      {!error && totalPaginas > 1 && (
        <nav className="mt-6 flex flex-wrap items-center justify-center gap-4" aria-label={ptLabel("Paginación de catálogos")}>
          <button type="button" disabled={pagina === 1 || loading} onClick={() => setPagina((current) => Math.max(1, current - 1))} className="rounded-xl border border-[var(--cjm-border)] px-4 py-2 text-sm font-semibold app-text disabled:opacity-40">Anterior</button>
          <span className="text-sm text-[var(--cjm-muted)]">Página {pagina} de {totalPaginas}</span>
          <button type="button" disabled={pagina === totalPaginas || loading} onClick={() => setPagina((current) => Math.min(totalPaginas, current + 1))} className="rounded-xl border border-[var(--cjm-border)] px-4 py-2 text-sm font-semibold app-text disabled:opacity-40">{"" + ptLabel("Siguiente") + ""}</button>
        </nav>
      )}
      <div className="mt-5 flex items-start gap-2 rounded-xl bg-[var(--cjm-surface-muted)] p-3 text-xs leading-5 text-[var(--cjm-muted)]"><HelpCircle size={17} className="mt-0.5 shrink-0"/><p><strong>{"" + ptLabel("En stock") + ""}</strong>{" " + ptLabel("es la cantidad registrada en el almacén 00.") + " "}<strong>Por fabricar</strong>{" " + ptLabel("suma las cantidades pendientes de todos los almacenes (incluido el 01).") + " "}<strong>{"" + ptLabel("Por servir") + ""}</strong>{uiPt(" y ")}<strong>{"" + ptLabel("Por recibir") + ""}</strong>{" " + ptLabel("corresponden al almacén 00. Los pendientes no se suman al stock disponible. Cuando no existe un registro para una cantidad, mostramos «—» en lugar de inventar un cero.") + ""}</p></div>
    </PageShell>
  );
}
