import { usePortugueseLabel as useUiPortuguese } from "../../i18n/LanguageContext.jsx";
import React from 'react';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { previewDays } from '../../utils/vacationPlanner.js';
import './VacationPlanner.css';

export function VacationPlanner({balance:b, form, setForm, onSubmit, busy, onCalendar, english=false, error, referenceDay}) {
    const uiPt = useUiPortuguese();
    const { language, t: translateLabel } = useLanguage();
    const t=(es,en)=>language==='pt'?translateLabel(es):english?en:es;
    const cfg=b.configuracion;
    const result=previewDays(form,b,referenceDay);
    const open=cfg.permitir_solicitudes && b.year>=2027;
    const format=day=>new Date(day+'T12:00:00Z').toLocaleDateString(language==='pt'?'pt-PT':english?'en-GB':'es-ES',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
    const reasons={
        blocked:t('No puedes solicitar este periodo. Hay un bloqueo por ','You cannot request this period. Blocked for ')+(result.blocks||[]).map(r=>r.motivo||t('organización interna','company scheduling')).join(' · '),
        dates:t('Comprueba el orden de las fechas y el año.','Check the date order and year.'),
        weekend:t('Empieza y termina de lunes a viernes.','Start and end on a weekday.'),
        empty:t('El periodo no tiene días de libre elección.','This period has no selectable working days.'),
        notice:t('Puedes empezar a partir del ','You can start from ')+format(result.min)+'.',
        max:t('El periodo supera el máximo permitido.','This exceeds the maximum length.'),
        balance:t('Te faltan días para este periodo.','You do not have enough days.')
    };
    const fields=[['fecha_inicio',t('Primer día','First day')],['fecha_fin',t('Último día incluido','Last day included')]];
    return <div className="vp">
        <aside>
            <small>{t('MI SALDO','MY BALANCE')} · {b.year}</small>
            <h2>{Number(b.dias_disponibles)} <span>{t('días disponibles','days left')}</span></h2>
            <progress aria-label={t('Saldo disponible','Available balance')} value={Number(b.dias_disponibles)} max={Math.max(1,Number(b.dias_libres)+Number(b.dias_arrastre||0))}/>
            <dl>{[[t('Cupo anual','Annual allowance'),b.allowance],[t('Ajustes','Adjustments'),b.ajustes],[t('Reservados por la empresa','Company days'),-b.dias_obligatorios],[t('Aprobados','Approved'),-b.dias_aprobados],[t('Pendientes de aprobación','Awaiting approval'),-b.dias_pendientes]].map(([label,n])=>
                <div key={label}><dt>{label}</dt><dd>{Number(n)}</dd></div>)}</dl>
            {!!Number(b.dias_arrastre) && <p>{t('Arrastre disponible','Carryover available')} · {b.dias_arrastre_disponibles} ({b.arrastre_limite_fecha})</p>}
            {!b.cupo_congelado && <p>{t('Saldo provisional hasta que RRHH fije el cupo.','Provisional until HR sets the allowance.')}</p>}
            {!!b.bloqueos?.length && <details className="my-3"><summary className="cursor-pointer">{t('Periodos bloqueados','Blocked periods')} ({b.bloqueos.length})</summary>
                {b.bloqueos.map(r=><p key={r.id}><strong>{r.motivo||t('Bloqueo','Blocked')}</strong><br/>{format(r.fecha_inicio)} – {format(r.fecha_fin)}</p>)}
            </details>}
            <button type="button" onClick={onCalendar}>{t('Ver disponibilidad','Check availability')} →</button>
        </aside>
        <form id="vacaciones-request-form" onSubmit={e=>{e.preventDefault();if(open && result.valid && !busy) onSubmit(e);}}>
            <small>01 &nbsp; / &nbsp; {t('FECHAS','DATES')}</small>
            <h2>{t('Planifica tus vacaciones','Plan your leave')}</h2>
            <p>{cfg.antelacion_minima_dias} {t('días de antelación','days’ notice')} · {t('Máximo de','Maximum')} {cfg.max_dias_consecutivos} {t('días laborables','working days')}</p>
            <div className="vp-fields">{fields.map(([name,label])=><label key={name}>{label}
                <input type="date" name={name} required disabled={busy} min={name==='fecha_fin' && form.fecha_inicio || b.year+'-01-01'} max={b.year+'-12-31'} value={form[name]}
                  onChange={e=>{const value=e.target.value;setForm(old=>({...old,[name]:value,...(name==='fecha_inicio' && value>old.fecha_fin?{fecha_fin:value}:{})}));}}/>
            </label>)}</div>
            <small>02 &nbsp; / &nbsp; {t('REVISIÓN','REVIEW')}</small>
            <div className="vp-review" aria-live="polite">
                {result.days!=null && result.reason!=='blocked' ? <>
                    <strong>{result.days} {result.days===1?t('día a descontar','day to deduct'):t('días a descontar','days to deduct')}{!Number(b.dias_arrastre) && result.remaining>=0 && t(' · Te quedarían ',' · Remaining ')+result.remaining}</strong>
                    <p>{t('No se descuentan','Excluded')} · {result.weekend} {t('de fin de semana','weekend days')} · {result.festive} {result.festive===1?t('festivo','holiday'):t('festivos','holidays')} · {result.fixed} {t('de empresa','company days')}</p>
                </>:!result.reason && <p>{t('Elige las dos fechas para ver cuántos días gastarías.','Choose both dates to see how many days you would use.')}</p>}
                {result.reason && <b>{reasons[result.reason]}</b>}
            </div>
            {open ? <>
                <label>{t('Comentario para RRHH (opcional)','Note to HR (optional)')}<input type="text" disabled={busy} value={form.motivo} onChange={e=>setForm({...form,motivo:e.target.value})}/></label>
                <p>{t('Al enviar se comprobarán los cupos y los bloqueos del equipo.','Team availability will be checked when submitting.')}</p>
                <button disabled={busy || !result.valid}>{busy?t('Enviando…','Sending…'):t('Enviar solicitud','Submit request')}</button>
            </>:<p>{t('Puedes hacer cálculos. No se admiten solicitudes para este año.','You can plan ahead. Requests are not open for this year.')}</p>}
            {error && <b role="alert">{uiPt(error)}</b>}
        </form>
    </div>;
}

export function HolidayList({balance:b,english=false}) {
    const { language, t: translateLabel } = useLanguage();
    const t=(es,en)=>language==='pt'?translateLabel(es):english?en:es;
    const rows=[...b.festivos.map(r=>({...r,holiday:true})),...(b.configuracion.fechas_obligatorias||[]).map(d=>({fecha:b.year+'-'+d,descripcion:t('Día de empresa','Company day')}))].sort((a,c)=>a.fecha.localeCompare(c.fecha));
    return <section className="vp-holidays">
        <small>MONTILLA · {b.year}</small>
        <h2>{b.festivos.length} {t('festivos activos','active holidays')}</h2>
        <p>{t('Los festivos no gastan saldo. La empresa ya reserva los días obligatorios que caen en laborable.','Holidays are free. Mandatory workdays are already reserved in your balance.')}</p>
        <ul>{rows.map(r=><li key={r.fecha+!!r.holiday} className={r.holiday?'':'vp-fixed'}>
            <time dateTime={r.fecha}>{new Date(r.fecha+'T12:00Z').toLocaleDateString(language==='pt'?'pt-PT':english?'en-GB':'es-ES',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'})}</time>
            <strong>{language === 'pt' ? translateLabel(r.descripcion || 'Festivo') : r.descripcion || t('Festivo','Holiday')}</strong>
        </li>)}</ul>
    </section>;
}
