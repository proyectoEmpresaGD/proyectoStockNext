export function madridDay(now = new Date()) {
    return new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Madrid' }).format(now);
}

export function previewDays(form, balance, today = madridDay()) {
    const {fecha_inicio:start, fecha_fin:end} = form;
    const cfg = balance.configuracion || {};
    const earliest = new Date(today + 'T12:00:00Z');
    earliest.setUTCDate(earliest.getUTCDate() + Number(cfg.antelacion_minima_dias ?? 21));
    const min = earliest.toISOString().slice(0,10);
    if (!start || !end) return {min};
    const valid = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && date.startsWith(balance.year+'-')
        && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
    if (!valid(start) || !valid(end) || end < start) return {min,reason:'dates'};
    const holidays = new Set(balance.festivos.map(r=>r.fecha));
    const mandatory = new Set(cfg.fechas_obligatorias || []);
    let days=0, weekend=0, festive=0, fixed=0, endpoint=false;
    for (const d=new Date(start); d<=new Date(end); d.setUTCDate(d.getUTCDate()+1)) {
        const key=d.toISOString().slice(0,10);
        if ([0,6].includes(d.getUTCDay())) {
            weekend++;
            if (key===start || key===end) endpoint=true;
        } else if (holidays.has(key)) festive++;
        else if (mandatory.has(key.slice(5))) fixed++;
        else days++;
    }
    const remaining = Number(balance.dias_disponibles)-days;
    const blocks=(balance.bloqueos || []).filter(r=>r.fecha_inicio<=end && r.fecha_fin>=start);
    const reason = blocks.length ? 'blocked' : endpoint ? 'weekend' : !days ? 'empty' : start<min ? 'notice'
        : days>Number(cfg.max_dias_consecutivos) ? 'max' : remaining<0 ? 'balance' : '';
    return {blocks,days,weekend,festive,fixed,remaining,reason,min,valid:!reason};
}
