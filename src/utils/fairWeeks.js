// Cada evento conserva su propio motivo aunque varios periodos se solapen.
export const fairs2027 = [
    ['Paris Déco Off', '2027-01-13', '2027-01-16'],
    ['Intergift Madrid', '2027-02-03', '2027-02-06'],
    ['Hábitat València', '2027-09-27', '2027-09-30'],
];

export function fairWeeks(start, end) {
    const date = value => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
        const day = new Date(value+'T12:00:00Z');
        return Number.isFinite(+day) && day.toISOString().slice(0,10)===value ? day : null;
    };
    const first = date(start), last = date(end);
    if (!first || !last || first > last) return null;
    const weekday = day => (day.getUTCDay()+6)%7;
    first.setUTCDate(first.getUTCDate()-weekday(first)-7);
    last.setUTCDate(last.getUTCDate()-weekday(last)+13);
    return {fecha_inicio:first.toISOString().slice(0,10),fecha_fin:last.toISOString().slice(0,10)};
}
