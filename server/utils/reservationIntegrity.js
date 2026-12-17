// All StockReact reservation mutations share this transaction lock. Physical
// stock rows are also locked; external ERP writes after commit remain possible.
export const lockReservationWrites = db => db.query('SELECT pg_advisory_xact_lock(783461205, 1)');
export const reservationConflict = message => Object.assign(new Error(message), { status: 409 });
export const madridDate = (date = new Date()) => {
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const get = type => parts.find(part => part.type === type).value;
    return [get('year'),get('month'),get('day')].join('-');
};

export async function validateStockForReservation(db, reserva, excludeId = null) {
    const existing = await db.query("SELECT 1 FROM clientes WHERE TRIM(codclien::text) = $1 AND COALESCE(UPPER(TRIM(dadobaja::text)), '') <> 'S' LIMIT 1", [reserva.codcliente]);
    if (!existing.rows.length) throw reservationConflict('El cliente no existe o está dado de baja.');
    // Use decimal strings in PostgreSQL for comparison, rather than binary floating point.
    const groups = new Map();
    for (const line of reserva.productos) {
        const key = JSON.stringify([line.codprodu, line.lotereservado]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(String(line.stockreservado));
    }
    for (const key of [...groups.keys()].sort()) {
        const [product, lot] = JSON.parse(key);
        const physical = await db.query(`
            SELECT stockactual FROM stocklotes
            WHERE UPPER(TRIM(codprodu)) = $1 AND TRIM(codlote) = $2
              AND TRIM(codalmac) ~ '^0+$'
              AND EXISTS (SELECT 1 FROM productos WHERE UPPER(TRIM(productos.codprodu)) = $1)
            ORDER BY ejercicio, codalmac, codprodu, codlote FOR UPDATE
        `, [product, lot]);
        if (physical.rows.length !== 1 || physical.rows[0].stockactual == null)
            throw reservationConflict(`El lote ${lot} de ${product} no existe o su stock no se puede identificar de forma inequívoca.`);
        const { rows } = await db.query(`
            SELECT (SELECT SUM(n) FROM unnest($4::numeric[]) AS q(n))
                 <= $5::numeric - COALESCE(SUM(pr.stockreservado),0) AS suficiente
            FROM productoreservados pr JOIN reservas r USING(idreserva)
            WHERE UPPER(TRIM(pr.codprodu)) = $1 AND TRIM(pr.lotereservado) = $2
              AND r.fechavencimientoreserva >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date
              AND ($3::integer IS NULL OR r.idreserva <> $3)
        `, [product, lot, excludeId, groups.get(key), physical.rows[0].stockactual]);
        if (!rows[0]?.suficiente) throw reservationConflict(`Stock insuficiente en el lote ${lot} de ${product}. Actualiza los lotes disponibles.`);
    }
}
