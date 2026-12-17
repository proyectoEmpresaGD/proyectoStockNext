const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;
const column = (columns, name, alias = 'p') => columns?.has(name) ? `${alias}.${quote(columns.get(name))}` : null;
const asText = (sql) => sql ? `TRIM(${sql}::text)` : `''::text`;
const asQuantity = (sql) => sql ? `COALESCE(${sql}::numeric, 0)` : '0::numeric';
const asNullableNumber = (sql) => sql ? `${sql}::numeric` : 'NULL::numeric';
const asDate = (sql) => sql ? `${sql}::timestamp` : 'NULL::timestamp';

/** Una línea técnica o informativa no constituye un producto pendiente.
 * No filtramos por precio: una línea sin coste puede ser un producto real.
 */
function realProductFilter(columns, alias = 'p') {
    const product = column(columns, 'codprodu', alias);
    const quantity = column(columns, 'cantidad', alias);
    if (!product || !quantity) return 'FALSE';
    return `${asText(product)} <> '' AND ${asQuantity(quantity)} > 0`;
}


/**
 * linservi es la fuente de verdad: P = pendiente, S = servido.
 * pedventa proporciona el cliente y los datos comerciales de cada línea;
 * pedventa_linea aporta el estado sin multiplicar filas si hay duplicados.
 */
export function determinePendingSource(tables) {
    const order = tables.pedventa;
    const line = tables.pedventa_linea;
    const orderKeys = ['codclien', 'codserpedventa', 'npedventa', 'linea', 'codprodu', 'cantidad'];
    const lineKeys = ['codserpedventa', 'npedventa', 'linea', 'codprodu', 'cantidad', 'linservi'];

    if (line?.has('linservi')) {
        if (orderKeys.every((key) => line.has(key)) && line.has('canservi')) {
            return { table: 'pedventa_linea', mode: 'status-direct', reliableClosure: true };
        }
        if (order && orderKeys.every((key) => order.has(key)) && lineKeys.every((key) => line.has(key))) {
            return { table: 'pedventa', mode: 'status', reliableClosure: order.has('cancerrada') };
        }
        // Algunas sincronizaciones solo incorporan los datos en pedventa_linea.
        if (['codclien', 'codserpedventa', 'npedventa', 'linea', 'codprodu', 'cantidad', 'linservi']
            .every((key) => line.has(key))) {
            return { table: 'pedventa_linea', mode: 'status-direct', reliableClosure: line.has('cancerrada') };
        }
        // Si existe linservi, nunca sustituimos su estado por una estimación
        // obtenida de albaranes: podría incluir pedidos ya servidos.
        return null;
    }

    const required = [...orderKeys, 'cantidad'];
    if (line && required.every((key) => line.has(key)) && line.has('canservi')) {
        return { table: 'pedventa_linea', mode: 'served', reliableClosure: line.has('cancerrada') };
    }
    if (order && required.every((key) => order.has(key))) {
        if (order.has('canservi')) {
            return { table: 'pedventa', mode: 'served', reliableClosure: order.has('cancerrada') };
        }
        const delivery = tables.albventa_linea;
        if (delivery && ['codclien', 'codserpedventa', 'npedventa', 'nrbpedvenlinea', 'cantidad']
            .every((key) => delivery.has(key))) {
            return { table: 'pedventa', mode: 'albaranes', reliableClosure: false };
        }
    }
    return null;
}

function pendingStatusFilter(tables, orderColumns, pendingOnly = true) {
    const lineColumns = tables.pedventa_linea;
    const match = ['codserpedventa', 'npedventa', 'linea', 'canal', 'ejercicio', 'empresa', 'codclien', 'codprodu']
        .filter((key) => lineColumns.has(key) && orderColumns.has(key))
        .map((key) => `${asText(column(lineColumns, key, 'l'))} = ${asText(column(orderColumns, key, 'p'))}`);
    return `EXISTS (
        SELECT 1 FROM public.pedventa_linea l
        WHERE ${match.join('\n          AND ')}
          AND ${realProductFilter(lineColumns, 'l')}
          AND UPPER(TRIM(${column(lineColumns, 'linservi', 'l')}::text)) ${pendingOnly ? "= 'P'" : "IN ('P', 'S')"}
    )`;
}

/** Si los pedidos existen pero ningún estado S/P enlaza con ellos,
 * no presentamos un resultado vacío que podría ocultar referencias pendientes. */
export function buildPendingStatusCoverageQuery(tables) {
    const columns = tables.pedventa;
    const customer = asText(column(columns, 'codclien'));
    const realProduct = realProductFilter(columns);
    return `SELECT
        EXISTS (SELECT 1 FROM public.pedventa p
                WHERE ${customer} = $1 AND ${realProduct}) AS tiene_pedidos,
        EXISTS (SELECT 1 FROM public.pedventa p
                WHERE ${customer} = $1 AND ${realProduct}
                  AND ${pendingStatusFilter(tables, columns, false)}) AS tiene_estados`;
}

export function buildPendingOrdersQuery(tables, source) {
    const columns = tables[source.table];
    const field = (name) => column(columns, name);
    const isStatus = source.mode === 'status' || source.mode === 'status-direct';
    const quantity = asQuantity(field('cantidad'));
    const servedColumn = field('canservi');
    const served = isStatus ? (servedColumn ? `${servedColumn}::numeric` : 'NULL::numeric')
        : source.mode === 'served' ? asQuantity(servedColumn) : 'COALESCE(a.entregado, 0)';
    const closed = source.mode === 'served' && source.reliableClosure
        ? asQuantity(field('cancerrada')) : '0::numeric';
    const pending = isStatus
        // Estado P fiable, pero no inventamos cantidades pendientes si no hay
        // cantidad servida. Ni un P ni un NULL equivalen a "nada servido".
        ? (servedColumn ? `CASE WHEN ${servedColumn} IS NOT NULL AND ${quantity} > (${served} + ${asQuantity(field('cancerrada'))})
            THEN GREATEST(${quantity} - ${served} - ${asQuantity(field('cancerrada'))}, 0::numeric)
            ELSE NULL::numeric END` : 'NULL::numeric')
        : `GREATEST(${quantity} - ${served} - ${closed}, 0::numeric)`;

    const direct = source.mode === 'status-direct';
    const status = direct ? `UPPER(TRIM(${field('linservi')}::text))` : 'NULL::text';
    const actualPending = direct ? `CASE WHEN ${status} IN ('S','C') THEN 0::numeric WHEN ${status} = 'P' THEN ${servedColumn ? `CASE WHEN ${servedColumn} IS NULL THEN NULL::numeric ELSE GREATEST(${quantity} - ${served} - ${asQuantity(field('cancerrada'))}, 0::numeric) END` : 'NULL::numeric'} ELSE NULL::numeric END` : pending;
    const statusWhere = source.mode === 'status'
        ? `AND ${pendingStatusFilter(tables, columns)}`
        : source.mode === 'status-direct'
            ? ''
            : '';

    const lines = `
        SELECT
            ${asText(field('canal'))} AS canal,
            ${field('ejercicio') ? asText(field('ejercicio')) : direct && field('fecha') ? `COALESCE(EXTRACT(YEAR FROM ${asDate(field('fecha'))})::text, '')` : "''::text"} AS ejercicio,
            ${asText(field('codserpedventa'))} AS serie,
            ${asText(field('npedventa'))} AS numero,
            ${asText(field('linea'))} AS linea,
            ${asDate(field('fecha'))} AS fecha,
            ${asDate(field('fecentre'))} AS entrega,
            ${asText(field('codprodu'))} AS codprodu,
            ${field('desprodu') ? `${field('desprodu')}::text` : `''::text`} AS desprodu,
            ${quantity} AS cantidad,
            ${served} AS servido,
            ${actualPending} AS pendiente,
            ${status} AS estado,
            ${asText(field('unidadventa'))} AS unidad,
            ${asText(field('referencia'))} AS referencia,
            ${asNullableNumber(field('importe'))} AS importe,
            ${asNullableNumber(field('precio'))} AS precio,
            ${asQuantity(field('dt1'))} AS dt1,
            ${asQuantity(field('dt2'))} AS dt2,
            ${asQuantity(field('dt3'))} AS dt3
        FROM public.${quote(source.table)} p
        ${source.mode === 'albaranes' ? `LEFT JOIN entregas a ON
              a.codclien = ${asText(field('codclien'))}
          AND a.serie = ${asText(field('codserpedventa'))}
          AND a.numero = ${asText(field('npedventa'))}
          AND a.linea = ${asText(field('linea'))}
          ${tables.albventa_linea.has('canal') && columns.has('canal') ? `AND a.canal = ${asText(field('canal'))}` : ''}
          ${tables.albventa_linea.has('ejercicio') && columns.has('ejercicio') ? `AND a.ejercicio = ${asText(field('ejercicio'))}` : ''}` : ''}
        WHERE ${asText(field('codclien'))} = $1
          AND ${realProductFilter(columns)}
        ${statusWhere}
    `;

    let cte = '';
    if (source.mode === 'albaranes') {
        const delivery = tables.albventa_linea;
        const f = (name) => column(delivery, name, 'd');
        cte = `entregas AS (
            SELECT ${asText(f('codclien'))} AS codclien,
                ${asText(f('codserpedventa'))} AS serie,
                ${asText(f('npedventa'))} AS numero,
                ${asText(f('nrbpedvenlinea'))} AS linea,
                ${asText(tables.albventa_linea.has('canal') && columns.has('canal') ? f('canal') : null)} AS canal,
                ${asText(tables.albventa_linea.has('ejercicio') && columns.has('ejercicio') ? f('ejercicio') : null)} AS ejercicio,
                SUM(${asQuantity(f('cantidad'))}) AS entregado
            FROM public.albventa_linea d
            WHERE ${asText(f('codclien'))} = $1
              AND ${f('npedventa')} IS NOT NULL
            GROUP BY 1, 2, 3, 4, 5, 6
        ),`;
    }

    // Se pagina por pedido, NO por líneas. No separar líneas del mismo pedido.
    // Con linservi, filtramos P y artículos reales, nunca por su precio ni por pendientes estimados.
    return `WITH ${cte}
        lineas AS (${lines}),
        pendientes AS (SELECT * FROM lineas ${direct ? "WHERE estado = 'P' AND (pendiente > 0 OR pendiente IS NULL)" : isStatus ? '' : 'WHERE pendiente > 0'}),
        pedidos_paginados AS (
            SELECT canal, ejercicio, serie, numero, MAX(fecha) AS fecha_pedido
            FROM pendientes
            GROUP BY canal, ejercicio, serie, numero
            ORDER BY fecha_pedido DESC NULLS LAST, serie DESC, numero DESC, canal, ejercicio
            LIMIT $2 OFFSET $3
        )
        SELECT p.* FROM ${direct ? 'lineas' : 'pendientes'} p
        JOIN pedidos_paginados o USING (canal, ejercicio, serie, numero)
        ORDER BY o.fecha_pedido DESC NULLS LAST, p.serie DESC, p.numero DESC,
                 p.linea COLLATE "C" ASC
    `;
}

const round = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/**
 * Importe de la línea del PEDIDO, no importe que falte por servir.
 * El ERP ya informa `importe` en pedventa: no debe depender de `canservi`.
 * Si la sincronización no trae ese campo, calculamos con precio y cantidad,
 * aplicando los descuentos disponibles y señalando que es un valor calculado.
 * Un importe explícito 0 es válido (muestras/artículos gratuitos).
 */
export function resolveOrderLineAmount(row) {
    const hasAmount = row.importe !== null && row.importe !== undefined && row.importe !== '';
    if (hasAmount && Number.isFinite(Number(row.importe))) {
        return { amount: round(Number(row.importe)), calculated: false };
    }

    const hasPrice = row.precio !== null && row.precio !== undefined && row.precio !== '';
    if (!hasPrice || !Number.isFinite(Number(row.precio)) || !Number.isFinite(Number(row.cantidad))) {
        return { amount: null, calculated: false };
    }

    const discountFactor = [row.dt1, row.dt2, row.dt3].reduce(
        (value, discount) => value * (1 - Math.min(Math.max(Number(discount) || 0, 0), 100) / 100),
        1
    );
    return { amount: round(Number(row.cantidad) * Number(row.precio) * discountFactor), calculated: true };
}

export function groupPendingOrderLines(rows, pageSize) {
    const map = new Map();
    for (const row of rows) {
        // Evitamos artículos de cabecera u observaciones sin producto/cantidad.
        if (!String(row.codprodu ?? '').trim() || !(Number(row.cantidad) > 0)) continue;
        const id = [row.canal, row.ejercicio, row.serie, row.numero].join('|');
        if (!map.has(id)) {
            map.set(id, {
                id,
                canal: row.canal,
                ejercicio: row.ejercicio,
                serie: row.serie,
                numero: row.numero,
                fecha: row.fecha,
                lineas: [],
                cantidadPendiente: 0,
                importePendiente: 0,
                importePedido: 0,
                importeCalculado: false,
            });
        }
        const order = map.get(id);
        const known = row.pendiente !== null && row.pendiente !== undefined && row.pendiente !== '';
        const pending = known && Number.isFinite(Number(row.pendiente))
            ? Math.max(0, Number(row.pendiente)) : null;
        const { amount: orderAmount, calculated } = resolveOrderLineAmount(row);

        // Campo histórico conservado por compatibilidad con clientes antiguos de
        // la API. No se utiliza para calcular ni mostrar el importe del pedido.
        const discount = [row.dt1, row.dt2, row.dt3].reduce(
            (product, value) => product * (1 - Math.min(Math.max(Number(value) || 0, 0), 100) / 100), 1
        );
        const pendingAmount = pending === null || row.precio === null || row.precio === undefined
            ? null : round(pending * Number(row.precio) * discount);

        order.lineas.push({
            linea: row.linea,
            codprodu: row.codprodu,
            desprodu: row.desprodu,
            fechaEntrega: row.entrega,
            cantidad: Number(row.cantidad) || 0,
            servido: row.servido === null || row.servido === undefined ? null : Number(row.servido),
            pendiente: pending,
            estado: row.estado || null,
            unidad: row.unidad || null,
            referencia: row.referencia || null,
            importePendiente: pendingAmount,
            importePedido: orderAmount,
            importeCalculado: calculated,
        });
        if (row.estado && (row.estado !== 'P' || pending === 0)) continue;
        order.cantidadPendiente = order.cantidadPendiente === null || pending === null
            ? null : order.cantidadPendiente + pending;
        order.importePendiente = order.importePendiente === null || pendingAmount === null
            ? null : order.importePendiente + pendingAmount;
        // Si alguna línea no trae importe ni precio, no mostramos un falso total
        // parcial como si fuera el importe completo de las líneas pendientes.
        order.importePedido = order.importePedido === null || orderAmount === null
            ? null : order.importePedido + orderAmount;
        order.importeCalculado ||= calculated;
    }
    const orders = [...map.values()];
    return {
        orders: orders.slice(0, pageSize).map((order) => ({
            ...order,
            cantidadPendiente: order.cantidadPendiente === null ? null : round(order.cantidadPendiente),
            importePendiente: order.importePendiente === null ? null : round(order.importePendiente),
            importePedido: order.importePedido === null ? null : round(order.importePedido),
        })),
        hasMore: orders.length > pageSize,
    };
}
