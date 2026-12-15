// Ejecutar dentro del bloqueo de inicialización de Vacaciones.
// La marca de auditoría conserva los cambios manuales de RRHH tras la carga inicial.
export async function prepareFairBlocks2027(client) {
    return client.query(`
WITH ferias(motivo, inicio, fin) AS (
    VALUES
        ('Paris Déco Off', DATE '2027-01-13', DATE '2027-01-16'),
        ('Intergift Madrid', DATE '2027-02-03', DATE '2027-02-06'),
        ('Hábitat València', DATE '2027-09-27', DATE '2027-09-30')
), periodos AS (
    SELECT motivo, inicio - EXTRACT(ISODOW FROM inicio)::int - 6 AS desde,
           fin - EXTRACT(ISODOW FROM fin)::int + 14 AS hasta
    FROM ferias
), nuevos AS (
    INSERT INTO vacaciones_semanas_bloqueadas (departamento, fecha_inicio, fecha_fin, motivo, activa)
    SELECT NULL, p.desde, p.hasta, p.motivo, TRUE
    FROM periodos p
    WHERE EXISTS (SELECT 1 FROM vacaciones_configuracion_anual WHERE year=2027 AND NOT cerrado)
      AND NOT EXISTS (SELECT 1 FROM vacaciones_auditoria WHERE year=2027 AND accion='ferias_globales_2027_v1')
      AND NOT EXISTS (
          SELECT 1 FROM vacaciones_semanas_bloqueadas b
          WHERE COALESCE(b.departamento,'')='' AND b.activa
            AND b.fecha_inicio<=p.desde AND b.fecha_fin>=p.hasta
      )
    RETURNING id, motivo, fecha_inicio, fecha_fin
)
INSERT INTO vacaciones_auditoria (accion, entidad_tipo, year, detalle)
SELECT 'ferias_globales_2027_v1','bloqueo',2027,
       jsonb_build_object('creados', COALESCE(jsonb_agg(to_jsonb(n) ORDER BY n.fecha_inicio),'[]'::jsonb))
FROM nuevos n
HAVING EXISTS (SELECT 1 FROM vacaciones_configuracion_anual WHERE year=2027 AND NOT cerrado)
   AND NOT EXISTS (SELECT 1 FROM vacaciones_auditoria WHERE year=2027 AND accion='ferias_globales_2027_v1')
RETURNING detalle;
    `);
}
