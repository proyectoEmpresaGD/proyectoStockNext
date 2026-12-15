// BOJA 84/2026, decreto 84/2026 y BOJA 210/2026, resolución de 23 de octubre.
// https://www.juntadeandalucia.es/boja/2026/84/1
// https://www.juntadeandalucia.es/boja/2026/210/25
export const montilla2027 = Object.freeze({
    "2027-01-01": "Año Nuevo",
    "2027-01-06": "Reyes Magos",
    "2027-03-01": "Día de Andalucía",
    "2027-03-25": "Jueves Santo",
    "2027-03-26": "Viernes Santo",
    "2027-05-01": "Fiesta del Trabajo",
    "2027-07-14": "Festivo local de Montilla",
    "2027-08-16": "Asunción de la Virgen",
    "2027-09-06": "Festivo local de Montilla",
    "2027-10-12": "Fiesta Nacional de España",
    "2027-11-01": "Todos los Santos",
    "2027-12-06": "Día de la Constitución",
    "2027-12-08": "Inmaculada Concepción",
    "2027-12-25": "Navidad"
});

// Una única sentencia. La marca impide reponer festivos que RRHH quite más adelante.
export async function prepareMontilla2027(client) {
    await client.query(`
        INSERT INTO vacaciones_configuracion_anual (year, permitir_solicitudes)
        VALUES (2027, FALSE) ON CONFLICT (year) DO NOTHING`);
    return client.query(`
        WITH carga AS (
            INSERT INTO vacaciones_no_laborables (fecha, descripcion, ambito, activa)
            SELECT f.key::date, f.value, 'Montilla, Córdoba, España', TRUE
            FROM jsonb_each_text($1::jsonb) f
            WHERE EXISTS (SELECT 1 FROM vacaciones_configuracion_anual WHERE year=2027 AND NOT cerrado)
              AND NOT EXISTS (SELECT 1 FROM vacaciones_auditoria WHERE year=2027 AND accion='calendario_montilla_2027')
            ON CONFLICT (fecha) DO NOTHING RETURNING fecha
        )
        INSERT INTO vacaciones_auditoria (accion, entidad_tipo, year, detalle)
        SELECT 'calendario_montilla_2027','calendario',2027,jsonb_build_object('fechas',jsonb_agg(fecha ORDER BY fecha))
        FROM carga HAVING count(*) > 0`, [JSON.stringify(montilla2027)]);
}

export function missingMontillaDays(rows) {
    const active = new Set(rows.filter(r => r.activa).map(r => r.fecha));
    return Object.keys(montilla2027).filter(date => !active.has(date));
}
