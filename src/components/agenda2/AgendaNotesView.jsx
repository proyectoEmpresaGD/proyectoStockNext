import { usePortugueseLabel as useUiPortuguese } from "../../i18n/LanguageContext.jsx";
import { usePortugueseLabel } from '../../i18n/LanguageContext.jsx';
import LocalizedElement from '../../i18n/LocalizedElement.jsx';
import TranslatedText from '../../i18n/TranslatedText.jsx';
import { QueryError } from '../../common/QueryState.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, FileText, Filter, Image as ImageIcon, Link2, Plus, Search, Star, UserRound } from 'lucide-react';
import { agendaClient } from '../../services/agendaClient';
import { EmptyAgenda, LoadingPanel, PriorityBadge, StatusBadge } from './AgendaUI';
import { formatDateTime, NOTE_TYPES } from './agendaUtils';

const PAGE_SIZE = 24;

export default function AgendaNotesView({ token, refreshKey, onNote, onNewNote }) {
    const uiPt = useUiPortuguese();
    const ptLabel = usePortugueseLabel();
    const [items, setItems] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [retry, setRetry] = useState(0);
    const [query, setQuery] = useState('');
    const [type, setType] = useState('');
    const [priority, setPriority] = useState('');
    const [state, setState] = useState('');
    const [featured, setFeatured] = useState(false);
    const [followUp, setFollowUp] = useState(false);

    useEffect(() => { setPage(1); }, [query, type, priority, state, featured, followUp]);

    useEffect(() => {
        const controller = new AbortController();
        setLoading(true); setError(false);
        const timer = setTimeout(() => {
            agendaClient.listNotes(token, {
                q: query,
                type,
                priority,
                state,
                featured: featured ? true : '',
                follow_up: followUp ? true : '',
                limit: PAGE_SIZE,
                offset: (page - 1) * PAGE_SIZE,
            }, controller.signal).then((response) => {
                if (controller.signal.aborted) return;
                if (!Array.isArray(response?.items)) throw new Error("Invalid notes response");
                setItems(response.items);
                setTotal(response?.total || 0);
            }).catch((requestError) => {
                if (!controller.signal.aborted && requestError.name !== 'AbortError') setError(true);
            }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
        }, query ? 280 : 0);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [featured, followUp, page, priority, query, refreshKey, retry, state, token, type]);

    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const typeMap = useMemo(() => Object.fromEntries(NOTE_TYPES.map((item) => [item.value, item.label])), []);

    return (
        <div className="grid gap-5">
            <section className="agenda2-filter-bar agenda2-notes-filter">
                <label className="agenda2-search-field"><Search size={17} /><LocalizedElement><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar en títulos, contenido o clientes" /></LocalizedElement></label>
                <label><Filter size={16} /><select value={type} onChange={(event) => setType(event.target.value)}><option value=""><TranslatedText>Todos los tipos</TranslatedText></option>{NOTE_TYPES.map((item) => <option key={item.value} value={item.value}>{uiPt(item.label)}</option>)}</select></label>
                <label><select value={priority} onChange={(event) => setPriority(event.target.value)}><option value=""><TranslatedText>Cualquier prioridad</TranslatedText></option><option value="baja"><TranslatedText>Baja</TranslatedText></option><option value="media"><TranslatedText>Media</TranslatedText></option><option value="alta"><TranslatedText>Alta</TranslatedText></option><option value="urgente"><TranslatedText>Urgente</TranslatedText></option></select></label>
                <label><select value={state} onChange={(event) => setState(event.target.value)}><option value=""><TranslatedText>Todos los estados</TranslatedText></option><option value="activa"><TranslatedText>Activa</TranslatedText></option><option value="pendiente"><TranslatedText>Pendiente</TranslatedText></option><option value="completada"><TranslatedText>Completada</TranslatedText></option><option value="archivada"><TranslatedText>Archivada</TranslatedText></option></select></label>
                <label className="agenda2-filter-check"><input type="checkbox" checked={featured} onChange={(event) => setFeatured(event.target.checked)} /><Star size={15} /> <TranslatedText>Destacadas</TranslatedText></label>
                <label className="agenda2-filter-check"><input type="checkbox" checked={followUp} onChange={(event) => setFollowUp(event.target.checked)} /><CalendarClock size={15} /> <TranslatedText>Con seguimiento</TranslatedText></label>
                <button type="button" onClick={onNewNote} className="cjm-primary-button inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-semibold"><Plus size={18} /> <TranslatedText>Nueva nota</TranslatedText></button>
            </section>

            {error ? <QueryError message={uiPt("No se pudieron cargar las notas.")} onRetry={() => setRetry(v => v + 1)} /> : loading ? <LocalizedElement><LoadingPanel label="Cargando notas…" /></LocalizedElement> : items.length ? (
                <>
                    <section className="agenda2-notes-grid">
                        {items.map((note) => (
                            <button type="button" key={note.id} className={`agenda2-note-card ${note.destacada ? 'agenda2-note-featured' : ''}`} onClick={() => onNote?.(note)}>
                                <div className="flex items-start justify-between gap-3">
                                    <span className="agenda2-note-icon"><FileText size={19} /></span>
                                    {note.destacada && <Star size={17} fill="currentColor" className="agenda2-star" />}
                                </div>
                                <div className="mt-4 flex flex-wrap gap-2"><StatusBadge status={note.estado} kind="note" /><PriorityBadge priority={note.prioridad} /><span className="agenda2-badge">{ptLabel(typeMap[note.tipo] || note.tipo)}</span></div>
                                <h3>{note.titulo}</h3>
                                <p>{note.contenido}</p>
                                <div className="agenda2-note-meta">
                                    {note.cliente_nombre && <span><UserRound size={13} /> {note.cliente_nombre}</span>}
                                    {note.fecha_seguimiento && <span><CalendarClock size={13} /> {formatDateTime(note.fecha_seguimiento)}</span>}
                                    {note.eventos?.length > 0 && <span><Link2 size={13} /> {note.eventos.length} <TranslatedText>visita</TranslatedText>{note.eventos.length > 1 ? 's' : ''}</span>}
                                    {note.imagenes?.length > 0 && <span><ImageIcon size={13} /> {note.imagenes.length} {ptLabel(note.imagenes.length > 1 ? "imágenes" : "imagen")}</span>}
                                </div>
                                <small><TranslatedText>Actualizada</TranslatedText> {formatDateTime(note.fechaactualizado || note.fechacreado)}</small>
                            </button>
                        ))}
                    </section>
                    <div className="agenda2-pagination">
                        <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}><TranslatedText>Anterior</TranslatedText></button>
                        <span>Página {page} <TranslatedText>de</TranslatedText> {pages} · {total} <TranslatedText>notas</TranslatedText></span>
                        <button type="button" disabled={page >= pages} onClick={() => setPage((current) => current + 1)}><TranslatedText>Siguiente</TranslatedText></button>
                    </div>
                </>
            ) : <LocalizedElement><EmptyAgenda icon={FileText} title="No hay notas con estos filtros" description="Crea una nota para registrar acuerdos, llamadas, incidencias o próximas acciones." action={<button type="button" onClick={onNewNote} className="cjm-primary-button min-h-11 rounded-xl px-4 font-semibold"><TranslatedText>Crear nota</TranslatedText></button>} /></LocalizedElement>}
        </div>
    );
}
