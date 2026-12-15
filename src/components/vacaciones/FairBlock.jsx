import React, {useState} from 'react';
import {fairWeeks, fairs2027} from '../../utils/fairWeeks.js';

const format = date => date.split('-').reverse().join('/');
export default function FairBlock({year, departments, blocks, onSave}) {
    const [[name, start, end], setEvent] = useState(['','','']);
    const [department,setDepartment]=useState('');
    const [busy,setBusy]=useState(false);
    const [notice,setNotice]=useState('');
    const period=fairWeeks(start,end);
    const sameYear=period && [period.fecha_inicio,period.fecha_fin].every(d=>d.startsWith(year+'-'));
    const exists=period && blocks.some(b=>b.activa && (!b.departamento || b.departamento===department) &&
        b.fecha_inicio<=period.fecha_inicio && b.fecha_fin>=period.fecha_fin);
    function change(next){setNotice('');setEvent(next);}
    async function save(){
        if (!sameYear || !name.trim() || exists || busy) return;
        setBusy(true);
        try {
            await onSave({...period, departamento:department,motivo:name.trim()+' · '+format(start)+' – '+format(end)});
            setNotice('Bloqueo guardado. Puedes revisarlo en la lista inferior.');
            setEvent(['','','']);
        } catch(e) {setNotice(e.message);}
        finally {setBusy(false);}
    }
    return <fieldset disabled={busy} className="my-4 space-y-3 rounded-xl bg-slate-50 p-4">
        <h3 className="font-semibold">Ferias y convenciones</h3>
        <p className="text-sm">Indica las fechas del evento. Se bloquean todas las semanas que ocupa, la anterior y la posterior, de lunes a domingo.</p>
        {year===2027 && <div className="vp-nav">{fairs2027.map(event=>
            <button type="button" key={event[0]} aria-pressed={name===event[0]} onClick={()=>change(event)}>{event[0]}</button>)}
            <button type="button" onClick={()=>change(['','',''])}>Otro evento</button></div>}
        <div className="grid gap-3 text-sm sm:grid-cols-2">
            <label>Evento<input className="block w-full rounded-lg border p-2" value={name} onChange={e=>change([e.target.value,start,end])}/></label>
            <label>Aplicar a<select className="block w-full rounded-lg border p-2" value={department} onChange={e=>{setNotice('');setDepartment(e.target.value);}}>
                <option value="">Toda la empresa</option>{departments.map(d=><option key={d}>{d}</option>)}
            </select></label>
            <label>Primer día del evento<input type="date" className="block w-full rounded-lg border p-2" value={start} onChange={e=>change([name,e.target.value,end])}/></label>
            <label>Último día del evento<input type="date" className="block w-full rounded-lg border p-2" value={end} onChange={e=>change([name,start,e.target.value])}/></label>
        </div>
        <div aria-live="polite" className="text-sm">
            {period && <strong>Del {format(period.fecha_inicio)} al {format(period.fecha_fin)}, ambos incluidos · {department||'Toda la empresa'}</strong>}
            {start && end && !period && <p>Revisa las fechas del evento.</p>}
            {period && !sameYear && <p>El periodo sale de este ejercicio. Usa los bloqueos manuales de cada año.</p>}
            {exists && <p>Estas fechas ya están cubiertas por un bloqueo activo.</p>}
            {notice && <p>{notice}</p>}
        </div>
        <button type="button" onClick={save} disabled={!name.trim() || !sameYear || !!exists || busy} className="rounded-xl bg-slate-900 px-4 py-3 text-sm text-white disabled:opacity-50">{busy?'Guardando…':'Bloquear periodo'}</button>
    </fieldset>;
}
