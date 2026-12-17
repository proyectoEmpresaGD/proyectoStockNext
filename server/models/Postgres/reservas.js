

import pool from '../../db/pool.js';
import { createHash } from 'node:crypto';
import { validateStockForReservation, lockReservationWrites, reservationConflict, madridDate } from '../../utils/reservationIntegrity.js';

const toDateOnly = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
};
const addDays = (date, days) => new Date(date.getTime() + days * 86400000);

const withVersion = (row) => row ? {
    ...row,
    version: createHash('sha256').update(JSON.stringify([
        row.usuario, row.codcliente, row.descripcion, row.fechareserva,
        row.fechavencimientoreserva, row.seriepedventa, row.npedventa,
        row.productos.map(p => [p.codprodu, p.lotereservado, p.stockreservado]).map(value => JSON.stringify(value)).sort(),
    ])).digest('hex'),
} : null;

const checkVersion = (current, expected) => {
    if (!expected || expected !== current.version) throw reservationConflict('La reserva ha cambiado. Actualiza la lista antes de continuar.');
};

const normalizeReservaInput = (input = {}) => {
    const productos = Array.isArray(input.productos) ? input.productos : [];

    return {
        usuario: String(input.usuario ?? '').trim(),
        codcliente: String(input.codcliente ?? '').trim(),
        descripcion: String(input.descripcion ?? '').trim(),
        seriepedventa: String(input.seriepedventa ?? '').trim() || null,
        fechareserva: input.fechareserva,
        fechavencimientoreserva: input.fechavencimientoreserva,
        npedventa:
            input.npedventa === '' || input.npedventa == null
                ? null
                : Number(input.npedventa),
        productos: productos.map((producto) => ({
            codprodu: String(producto.codprodu ?? '').trim().toUpperCase(),
            stockreservado:
                producto.stockreservado === '' || producto.stockreservado === undefined
                    ? null
                    : Number(producto.stockreservado),
            lotereservado: producto.lotereservado ? String(producto.lotereservado).trim() : null,
        })),
    };
};

const validateReservaInput = (reserva) => {
    if (!reserva.usuario) return 'El usuario es obligatorio.';
    if (!reserva.codcliente) return 'El código de cliente es obligatorio.';
    if (!reserva.fechareserva) return 'La fecha de reserva es obligatoria.';
    if (!reserva.fechavencimientoreserva) return 'La fecha de vencimiento es obligatoria.';

    const fechaReserva = toDateOnly(reserva.fechareserva);
    const fechaVencimiento = toDateOnly(reserva.fechavencimientoreserva);

    if (!fechaReserva) {
        return 'La fecha de reserva no es válida.';
    }

    if (!fechaVencimiento) {
        return 'La fecha de vencimiento no es válida.';
    }

    const today = toDateOnly(madridDate());

    const maxFechaVencimiento = addDays(today, 14);
    if (fechaReserva > today) return 'La fecha de reserva no puede ser posterior a hoy.';

    if (fechaVencimiento < today) {
        return 'La fecha de vencimiento no puede ser anterior a hoy.';
    }

    if (fechaVencimiento > maxFechaVencimiento) {
        return 'La fecha de vencimiento no puede ser superior a 14 días desde hoy.';
    }

    if (fechaVencimiento < fechaReserva) {
        return 'La fecha de vencimiento no puede ser anterior a la fecha de reserva.';
    }

    if (reserva.npedventa !== null && (!Number.isSafeInteger(reserva.npedventa) || reserva.npedventa <= 0 || reserva.npedventa > 2147483647)) return 'El número de pedido no es válido.';

    if (!Array.isArray(reserva.productos) || reserva.productos.length === 0) {
        return 'La reserva debe tener al menos un producto.';
    }

    for (const producto of reserva.productos) {
        if (!producto.codprodu) {
            return 'Cada línea debe tener un código de producto.';
        }

        if (!producto.lotereservado) {
            return 'Cada producto reservado debe tener un lote seleccionado.';
        }

        if (!Number.isFinite(producto.stockreservado) || producto.stockreservado <= 0 || !Number.isSafeInteger(Math.round(producto.stockreservado * 100)) || Math.abs(producto.stockreservado * 100 - Math.round(producto.stockreservado * 100)) > 1e-7) {
            return 'Cada producto reservado debe tener metros mayores que 0 y como máximo dos decimales.';
        }
    }

    return null;
};

// Keep one persisted line per product and lot; validation still sees all
// requested quantities before the merge, so repeated lines cannot evade it.
const consolidateLines = (lines) => {
    const grouped = new Map();
    for (const line of lines) {
        const key = JSON.stringify([line.codprodu, line.lotereservado]);
        const cents = (grouped.get(key)?.cents || 0) + Math.round(line.stockreservado * 100);
        if (!Number.isSafeInteger(cents)) throw new Error('Cantidad reservada fuera de rango.');
        grouped.set(key, { ...line, cents });
    }
    return [...grouped.values()].map(({cents, ...line}) => ({...line, stockreservado: cents / 100}));
};

export class ReservasModel {
    static async getReservas() {
        const { rows } = await pool.query(`
            SELECT
                r.idreserva,
                r.usuario,
                r.codcliente,
                c.razclien,
                r.descripcion,
                r.fechareserva,
                r.fechavencimientoreserva,
                r.seriepedventa,
                r.npedventa,
                CASE
                    WHEN r.fechavencimientoreserva >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date THEN true
                    ELSE false
                END AS activa,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'codprodu', pr.codprodu,
                            'desprodu', p.desprodu,
                            'stockreservado', pr.stockreservado,
                            'lotereservado', pr.lotereservado
                        )
                        ORDER BY pr.codprodu, pr.lotereservado
                    ) FILTER (WHERE pr.codprodu IS NOT NULL),
                    '[]'
                ) AS productos
            FROM reservas r
            LEFT JOIN clientes c
                ON TRIM(CAST(c.codclien AS text)) = TRIM(CAST(r.codcliente AS text))
            LEFT JOIN productoreservados pr
                ON pr.idreserva = r.idreserva
            LEFT JOIN productos p
                ON UPPER(p.codprodu) = UPPER(pr.codprodu)
            GROUP BY
                r.idreserva,
                c.razclien
            ORDER BY
                r.fechavencimientoreserva ASC,
                r.idreserva DESC;
        `);

        return rows.map(withVersion);
    }

    static async getReservaById({ idreserva, db = pool }) {
        const { rows } = await db.query(
            `
            SELECT
                r.idreserva,
                r.usuario,
                r.codcliente,
                c.razclien,
                r.descripcion,
                r.fechareserva,
                r.fechavencimientoreserva,
                r.seriepedventa,
                r.npedventa,
                CASE
                    WHEN r.fechavencimientoreserva >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date THEN true
                    ELSE false
                END AS activa,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'codprodu', pr.codprodu,
                            'desprodu', p.desprodu,
                            'stockreservado', pr.stockreservado,
                            'lotereservado', pr.lotereservado
                        )
                        ORDER BY pr.codprodu, pr.lotereservado
                    ) FILTER (WHERE pr.codprodu IS NOT NULL),
                    '[]'
                ) AS productos
            FROM reservas r
            LEFT JOIN clientes c
                ON TRIM(CAST(c.codclien AS text)) = TRIM(CAST(r.codcliente AS text))
            LEFT JOIN productoreservados pr
                ON pr.idreserva = r.idreserva
            LEFT JOIN productos p
                ON UPPER(p.codprodu) = UPPER(pr.codprodu)
            WHERE r.idreserva = $1
            GROUP BY
                r.idreserva,
                c.razclien;
            `,
            [idreserva]
        );

        return withVersion(rows[0]);
    }

    static async setReservas({ input }) {
        const reserva = normalizeReservaInput(input);
        const validationError = validateReservaInput(reserva);

        if (validationError) {
            throw new Error(validationError);
        }

        const client = await pool.connect();

        try {
            await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await lockReservationWrites(client);
            await validateStockForReservation(client, reserva);
            reserva.productos = consolidateLines(reserva.productos);

            const { rows } = await client.query(
                `
                INSERT INTO reservas (
                    usuario,
                    codcliente,
                    descripcion,
                    fechareserva,
                    fechavencimientoreserva,
                    seriepedventa,
                    npedventa
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                RETURNING *;
                `,
                [
                    reserva.usuario,
                    reserva.codcliente,
                    reserva.descripcion,
                    reserva.fechareserva,
                    reserva.fechavencimientoreserva,
                    reserva.seriepedventa,
                    reserva.npedventa,
                ]
            );

            const nuevaReserva = rows[0];

            for (const producto of reserva.productos) {
                await client.query(
                    `
                    INSERT INTO productoreservados (
                        idreserva,
                        codprodu,
                        stockreservado,
                        lotereservado
                    )
                    VALUES ($1, $2, $3, $4);
                    `,
                    [
                        nuevaReserva.idreserva,
                        producto.codprodu,
                        producto.stockreservado,
                        producto.lotereservado,
                    ]
                );
            }

            const result = await ReservasModel.getReservaById({ idreserva: nuevaReserva.idreserva, db: client });
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    static async getLotesDisponiblesByProducto({ codprodu, excludeId = null }) {
        const { rows } = await pool.query(`
            WITH physical AS (
                SELECT UPPER(TRIM(codprodu)) AS codprodu, TRIM(codlote) AS codlote,
                       SUM(stockactual) AS stocktotal, COUNT(*) AS records
                FROM stocklotes
                WHERE UPPER(TRIM(codprodu)) = UPPER(TRIM($1))
                  AND TRIM(codalmac) ~ '^0+$'
                GROUP BY 1, 2
            ), booked AS (
                SELECT TRIM(pr.lotereservado) AS codlote, SUM(pr.stockreservado) AS stockreservado
                FROM productoreservados pr JOIN reservas r USING (idreserva)
                WHERE UPPER(TRIM(pr.codprodu)) = UPPER(TRIM($1))
                  AND r.fechavencimientoreserva >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date
                  AND ($2::integer IS NULL OR r.idreserva <> $2)
                GROUP BY 1
            )
            SELECT p.codprodu, p.codlote, p.stocktotal, COALESCE(b.stockreservado,0) AS stockreservado,
                   CASE WHEN p.records = 1 THEN GREATEST(p.stocktotal - COALESCE(b.stockreservado,0),0)
                        ELSE 0 END AS stockdisponible
            FROM physical p LEFT JOIN booked b USING(codlote)
            WHERE p.stocktotal > 0 ORDER BY p.codlote
        `, [codprodu, excludeId]);
        return rows.map(row => ({ ...row, stocktotal: Number(row.stocktotal),
            stockreservado: Number(row.stockreservado), stockdisponible: Number(row.stockdisponible) }));
    }

    static async updateReservas({ idreserva, input }) {
        const reserva = normalizeReservaInput(input);
        const validationError = validateReservaInput(reserva);

        if (validationError) {
            throw new Error(validationError);
        }

        const client = await pool.connect();

        try {
            await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await lockReservationWrites(client);
            const current = await ReservasModel.getReservaById({ idreserva, db: client });
            if (!current) { await client.query('ROLLBACK'); return null; }
            checkVersion(current, input.version);
            await validateStockForReservation(client, reserva, idreserva);
            reserva.productos = consolidateLines(reserva.productos);
            // Preserve the original creator even when another authorized user edits.
            reserva.usuario = current.usuario;

            const { rows } = await client.query(
                `
                UPDATE reservas
                SET
                    usuario = $2,
                    codcliente = $3,
                    descripcion = $4,
                    fechareserva = $5,
                    fechavencimientoreserva = $6,
                    seriepedventa = $7,
                    npedventa = $8
                WHERE idreserva = $1
                RETURNING *;
                `,
                [
                    idreserva,
                    reserva.usuario,
                    reserva.codcliente,
                    reserva.descripcion,
                    reserva.fechareserva,
                    reserva.fechavencimientoreserva,
                    reserva.seriepedventa,
                    reserva.npedventa,
                ]
            );

            if (!rows[0]) {
                await client.query('ROLLBACK');
                return null;
            }

            await client.query(
                `
                DELETE FROM productoreservados
                WHERE idreserva = $1;
                `,
                [idreserva]
            );

            for (const producto of reserva.productos) {
                await client.query(
                    `
                    INSERT INTO productoreservados (
                        idreserva,
                        codprodu,
                        stockreservado,
                        lotereservado
                    )
                    VALUES ($1, $2, $3, $4);
                    `,
                    [
                        idreserva,
                        producto.codprodu,
                        producto.stockreservado,
                        producto.lotereservado,
                    ]
                );
            }

            const result = await ReservasModel.getReservaById({ idreserva, db: client });
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    static async deleteReservas({ idreserva, version }) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await lockReservationWrites(client);
            const current = await ReservasModel.getReservaById({ idreserva, db: client });
            if (!current) { await client.query('ROLLBACK'); return null; }
            checkVersion(current, version);
            const { rows } = await client.query('DELETE FROM reservas WHERE idreserva = $1 RETURNING *', [idreserva]);
            await client.query('COMMIT');
            return rows[0] || null;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally { client.release(); }
    }

    static async getReservasActivasByProducto({ codprodu }) {
        const { rows } = await pool.query(
            `
            SELECT
                r.idreserva,
                r.usuario,
                r.codcliente,
                c.razclien,
                r.descripcion,
                r.fechareserva,
                r.fechavencimientoreserva,
                r.seriepedventa,
                r.npedventa,
                pr.codprodu,
                p.desprodu,
                pr.stockreservado,
                pr.lotereservado
            FROM reservas r
            INNER JOIN productoreservados pr
                ON pr.idreserva = r.idreserva
            LEFT JOIN clientes c
                ON TRIM(CAST(c.codclien AS text)) = TRIM(CAST(r.codcliente AS text))
            LEFT JOIN productos p
                ON UPPER(p.codprodu) = UPPER(pr.codprodu)
            WHERE UPPER(pr.codprodu) = UPPER($1)
              AND r.fechavencimientoreserva >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date
            ORDER BY
                r.fechavencimientoreserva ASC,
                r.idreserva DESC;
            `,
            [codprodu]
        );

        return rows;
    }

    static async getReservasActivasNuevas({ afterId = 0 }) {
        const { rows } = await pool.query(
            `
        SELECT
            r.idreserva,
            r.usuario,
            r.codcliente,
            c.razclien,
            r.descripcion,
            r.fechareserva,
            r.fechavencimientoreserva,
            r.seriepedventa,
            r.npedventa,
            true AS activa,
            COALESCE(
                json_agg(
                    json_build_object(
                        'codprodu', pr.codprodu,
                        'desprodu', p.desprodu,
                        'stockreservado', pr.stockreservado,
                        'lotereservado', pr.lotereservado
                    )
                    ORDER BY pr.codprodu, pr.lotereservado
                ) FILTER (WHERE pr.codprodu IS NOT NULL),
                '[]'
            ) AS productos
        FROM reservas r
        LEFT JOIN clientes c
            ON TRIM(CAST(c.codclien AS text)) = TRIM(CAST(r.codcliente AS text))
        LEFT JOIN productoreservados pr
            ON pr.idreserva = r.idreserva
        LEFT JOIN productos p
            ON UPPER(p.codprodu) = UPPER(pr.codprodu)
        WHERE r.fechavencimientoreserva >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date
          AND r.idreserva > $1
        GROUP BY
            r.idreserva,
            c.razclien
        ORDER BY
            r.idreserva ASC;
        `,
            [afterId]
        );

        return rows;
    }

    static async getStockReservadoActivoByProducto() {
        const { rows } = await pool.query(`
            SELECT
                UPPER(pr.codprodu) AS codprodu,
                COALESCE(SUM(pr.stockreservado), 0) AS stockreservado
            FROM productoreservados pr
            INNER JOIN reservas r
                ON r.idreserva = pr.idreserva
            WHERE r.fechavencimientoreserva >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date
            GROUP BY UPPER(pr.codprodu);
        `);

        return rows;
    }

    static async getStockReservadoActivoByProductoYLote() {
        const { rows } = await pool.query(`
            SELECT
                UPPER(pr.codprodu) AS codprodu,
                TRIM(pr.lotereservado) AS lotereservado,
                COALESCE(SUM(pr.stockreservado), 0) AS stockreservado
            FROM productoreservados pr
            INNER JOIN reservas r
                ON r.idreserva = pr.idreserva
            WHERE r.fechavencimientoreserva >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date
              AND pr.lotereservado IS NOT NULL
              AND TRIM(pr.lotereservado) <> ''
            GROUP BY
                UPPER(pr.codprodu),
                TRIM(pr.lotereservado);
        `);

        return rows;
    }
}