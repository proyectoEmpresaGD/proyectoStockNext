import { CLIENT_FIELDS } from '../../schemas/clients.js';


import pool from '../../db/pool.js';
import { buildOrderHInvoiceExclusionSql } from '../../utils/clientInvoiceSeriesAccess.js';

const buildNormalizedClientSearch = (fieldName) => `
  regexp_replace(
    translate(
      lower(${fieldName}),
      'áàäâãåéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
      'aaaaaaeeeeiiiiooooouuuuncaaaaaaeeeeiiiiooooouuuunc'
    ),
    '[^a-z0-9]',
    '',
    'g'
  )
`;


// El directorio y sus búsquedas solo muestran clientes activos. La columna
// puede venir con espacios de relleno del ERP (por ejemplo, 'S '), así que
// normalizamos antes de comparar. Los detalles por código se conservan para
// consultas históricas y no se modifica ningún registro.
const buildActiveClientFilter = (alias = 'clientes') =>
    `COALESCE(UPPER(TRIM(${alias}.dadobaja::text)), '') <> 'S'`;

const normalizeClientSearchTerm = (value = '') =>
    value
        .toString()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

const normalizeCodrepres = (codrepres) => {
    if (codrepres === undefined) return undefined;

    if (Array.isArray(codrepres)) {
        return [...new Set(
            codrepres.map((codrepre) => String(codrepre).trim()).filter(Boolean)
        )];
    }

    if (typeof codrepres === 'string') {
        return [...new Set(
            codrepres
                .replace(/[{}"]/g, '')
                .split(',')
                .map((codrepre) => codrepre.trim())
                .filter(Boolean)
        )];
    }

    return [];
};

const normalizeCodclienList = (codclien) => {
    if (codclien === undefined) return undefined;

    if (Array.isArray(codclien)) {
        return [...new Set(
            codclien.map((value) => String(value).trim()).filter(Boolean)
        )];
    }

    return [...new Set(
        String(codclien)
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean)
    )];
};

const hasEmptyCodrepresFilter = (codrepres) => {
    const normalizedCodrepres = normalizeCodrepres(codrepres);
    return Array.isArray(normalizedCodrepres) && normalizedCodrepres.length === 0;
};

const hasEmptyCodclienFilter = (codclien) => {
    const normalizedCodclien = normalizeCodclienList(codclien);
    return Array.isArray(normalizedCodclien) && normalizedCodclien.length === 0;
};

const addCodrepresFilter = ({ queryText, params, codrepres, tableAlias = '' }) => {
    const normalizedCodrepres = normalizeCodrepres(codrepres);

    if (normalizedCodrepres === undefined) {
        return queryText;
    }

    const fieldPrefix = tableAlias ? `${tableAlias}.` : '';

    queryText += ` AND ${fieldPrefix}codrepre = ANY($${params.length + 1})`;
    params.push(normalizedCodrepres);

    return queryText;
};

const addCodclienFilter = ({ queryText, params, codclien, tableAlias = '' }) => {
    const normalizedCodclien = normalizeCodclienList(codclien);

    if (normalizedCodclien === undefined) {
        return queryText;
    }

    const fieldPrefix = tableAlias ? `${tableAlias}.` : '';

    queryText += ` AND ${fieldPrefix}codclien = ANY($${params.length + 1})`;
    params.push(normalizedCodclien);

    return queryText;
};

// Un solo constructor para filtros de cartera, ubicación y búsqueda.
// La lista, el total y la ordenación deben representar el mismo conjunto.
const buildClientWhere = ({ codpais, codprovi, query, status, codrepres, codclien, cliente }, alias = 'c') => {
    let queryText = `WHERE ${buildActiveClientFilter(alias)}`;
    const params = [];

    queryText = addCodclienFilter({ queryText, params, codclien, tableAlias: alias });
    queryText = addCodrepresFilter({ queryText, params, codrepres, tableAlias: alias });

    if (codpais) {
        queryText += ` AND ${alias}.codpais = $${params.length + 1}`;
        params.push(codpais);
    }
    if (codprovi) {
        queryText += ` AND ${alias}.codprovi = $${params.length + 1}`;
        params.push(codprovi);
    }
    if (cliente) {
        queryText += ` AND BTRIM(${alias}.codclien::text) = $${params.length + 1}`;
        params.push(String(cliente).trim());
    }
    if (query) {
        const normalizedQuery = normalizeClientSearchTerm(query);
        queryText += ` AND (
            ${buildNormalizedClientSearch(`${alias}.razclien`)} LIKE $${params.length + 1}
            OR ${buildNormalizedClientSearch(`${alias}.codclien::text`)} LIKE $${params.length + 1}
            OR ${buildNormalizedClientSearch(`to_jsonb(${alias})->>'nomcomer'`)} LIKE $${params.length + 1}
        )`;
        params.push(`%${normalizedQuery}%`);
    }
    if (status) {
        // Mantener el parámetro histórico. La compatibilidad del campo ERP
        // debe revisarse en staging antes de ampliar sus valores admitidos.
        queryText += ` AND ${alias}.estado = $${params.length + 1}`;
        params.push(status);
    }
    return { queryText, params };
};

// Paridad con el importe mostrado previamente en el navegador: se aplican
// descuentos positivos por línea, y cada importe negativo se limita a cero.
const buildClientOrderAmountSql = (alias = 'p') => `GREATEST(
    COALESCE(${alias}.importe, 0)
    * (CASE WHEN COALESCE(${alias}.dt1, 0) > 0 THEN 1 - ${alias}.dt1 / 100 ELSE 1 END)
    * (CASE WHEN COALESCE(${alias}.dt2, 0) > 0 THEN 1 - ${alias}.dt2 / 100 ELSE 1 END)
    * (CASE WHEN COALESCE(${alias}.dt3, 0) > 0 THEN 1 - ${alias}.dt3 / 100 ELSE 1 END),
    0
)`;

export class ClienteModel {
    static async getAll({ offset, limit, codpais, codprovi, query, status, codrepres, codclien, cliente, canViewHInvoices = false }) {
        if (hasEmptyCodrepresFilter(codrepres) || hasEmptyCodclienFilter(codclien)) {
            return [];
        }
        const { queryText: whereSql, params } = buildClientWhere({ codpais, codprovi, query, status, codrepres, codclien, cliente });
        const queryText = `
            WITH pagina AS MATERIALIZED (
                SELECT c.* FROM clientes c
                ${whereSql}
                ORDER BY c.localidad ASC NULLS LAST, c.codclien ASC
                LIMIT $${params.length + 1}
                OFFSET $${params.length + 2}
            ),
            importes_pagina AS MATERIALIZED (
                SELECT p.codclien, SUM(${buildClientOrderAmountSql('p')}) AS total_billing
                FROM pedventa p
                WHERE p.codclien IN (SELECT c.codclien FROM pagina c)
                ${canViewHInvoices ? '' : `AND ${buildOrderHInvoiceExclusionSql('p')}`}
                GROUP BY p.codclien
            )
            SELECT c.*,
                (SELECT MAX(v.fecha) FROM visitas v
                 WHERE v.cliente_id = c.codclien AND v.estado = 'completada') AS "ultimaVisita",
                COALESCE(importes_pagina.total_billing, 0) AS total_billing
            FROM pagina c
            LEFT JOIN importes_pagina ON importes_pagina.codclien = c.codclien
            ORDER BY c.localidad ASC NULLS LAST, c.codclien ASC
        `;
        params.push(Number(limit), Number(offset));
        try {
            const { rows } = await pool.query(queryText, params);
            return rows;
        } catch (error) {
            console.error('Error fetching clients:', error);
            throw new Error('Error fetching clients');
        }
    }

    static async searchForFair({ query, limit = 12, codrepres, codclien }) {
        if (hasEmptyCodrepresFilter(codrepres) || hasEmptyCodclienFilter(codclien)) return [];
        const terms = String(query ?? '').split(/\s+/).map(normalizeClientSearchTerm).filter(Boolean).slice(0, 8);
        if (!terms.length) return [];
        const { queryText: whereSql, params } = buildClientWhere({ codrepres, codclien });
        const search = buildNormalizedClientSearch("concat_ws(' ', c.codclien, c.razclien, to_jsonb(c)->>'nomcomer', to_jsonb(c)->>'nomclien', c.nif, c.email, c.tlfno, c.localidad, c.codpais)");
        params.push(terms, normalizeClientSearchTerm(query), Math.min(20, Math.max(1, Number(limit) || 12)));
        const n = params.length;
        const { rows } = await pool.query(`SELECT c.* FROM clientes c ${whereSql}
          AND (
            ${buildNormalizedClientSearch('c.razclien')} LIKE ('%' || $${n-1} || '%')
            OR ${buildNormalizedClientSearch('c.codclien::text')} LIKE ('%' || $${n-1} || '%')
            OR NOT EXISTS (SELECT 1 FROM unnest($${n-2}::text[]) AS w(term) WHERE strpos(${search}, w.term)=0)
          )
          ORDER BY CASE WHEN ${buildNormalizedClientSearch('c.codclien::text')} = $${n-1} THEN 0
                        WHEN ${buildNormalizedClientSearch('c.razclien')} = $${n-1} THEN 1
                        WHEN ${buildNormalizedClientSearch('c.codclien::text')} LIKE ($${n-1} || '%') THEN 2
                        WHEN ${buildNormalizedClientSearch('c.razclien')} LIKE ($${n-1} || '%') THEN 3
                        WHEN ${buildNormalizedClientSearch('c.razclien')} LIKE ('%' || $${n-1} || '%') THEN 4 ELSE 5 END,
                   c.razclien, c.codclien LIMIT $${n}`, params);
        return rows;
    }

    static async getCount({ codpais, codprovi, query, status, codrepres, codclien, cliente }) {
        if (hasEmptyCodrepresFilter(codrepres) || hasEmptyCodclienFilter(codclien)) {
            return 0;
        }
        const { queryText: whereSql, params } = buildClientWhere({ codpais, codprovi, query, status, codrepres, codclien, cliente });
        const queryText = `SELECT COUNT(*)::int AS total FROM clientes c ${whereSql}`;
        try {
            const { rows } = await pool.query(queryText, params);
            return Number(rows[0]?.total ?? rows[0]?.count ?? 0);
        } catch (error) {
            console.error('Error counting clients:', error);
            throw new Error('Error counting clients');
        }
    }

    static async search({ query, limit = 10, codrepres, codclien, codpais, codprovi }) {
        if (hasEmptyCodrepresFilter(codrepres) || hasEmptyCodclienFilter(codclien)) {
            return [];
        }

        try {
            const normalizedQuery = normalizeClientSearchTerm(query);

            let searchQuery = `
                SELECT * 
                FROM clientes
                WHERE ${buildActiveClientFilter()}
                AND (
                    ${buildNormalizedClientSearch('razclien')} LIKE $1
                    OR ${buildNormalizedClientSearch('codclien::text')} LIKE $1
                    OR ${buildNormalizedClientSearch("to_jsonb(clientes)->>'nomcomer'")} LIKE $1
                )
            `;

            const params = [`%${normalizedQuery}%`];

            searchQuery = addCodclienFilter({
                queryText: searchQuery,
                params,
                codclien,
            });

            searchQuery = addCodrepresFilter({
                queryText: searchQuery,
                params,
                codrepres,
            });

            if (codpais) {
                searchQuery += ` AND codpais = $${params.length + 1}`;
                params.push(codpais);
            }
            if (codprovi) {
                searchQuery += ` AND codprovi = $${params.length + 1}`;
                params.push(codprovi);
            }
            searchQuery += `
                ORDER BY razclien ASC, codclien ASC
                LIMIT $${params.length + 1}
            `;

            params.push(Number(limit));

            const { rows } = await pool.query(searchQuery, params);
            return rows;
        } catch (error) {
            console.error('Error searching clients:', error);
            throw new Error('Error searching clients');
        }
    }

    static async checkExisting({ query, localidad = '', limit = 8 }) {
        const normalizeWords = (value = '') =>
            value
                .toString()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, ' ')
                .trim()
                .replace(/\s+/g, ' ');

        const normalizedWords = normalizeWords(query);
        const normalizedCompact = normalizeClientSearchTerm(query).toUpperCase();
        const normalizedLocalidad = normalizeWords(localidad);
        const safeLimit = Math.min(Math.max(Number(limit) || 8, 1), 12);

        if (normalizedCompact.length < 3) {
            return [];
        }

        // Para la búsqueda global evitamos regexp_replace + translate sobre cuatro
        // columnas a la vez. Esa consulta era innecesariamente costosa y, con una
        // conexión remota, podía acabar con la sesión cerrada por el servidor.
        const nameExpression = `
            translate(
                lower(COALESCE(razclien::text, '')),
                'áàäâãåéèëêíìïîóòöôõúùüûñç',
                'aaaaaaeeeeiiiiooooouuuunc'
            )
        `;
        const localityExpression = `
            translate(
                lower(COALESCE(localidad::text, '')),
                'áàäâãåéèëêíìïîóòöôõúùüûñç',
                'aaaaaaeeeeiiiiooooouuuunc'
            )
        `;
        const nifExpression = `
            upper(
                replace(
                    replace(
                        replace(COALESCE(nif::text, ''), ' ', ''),
                        '-', ''
                    ),
                    '.', ''
                )
            )
        `;
        const codeExpression = `upper(trim(COALESCE(codclien::text, '')))`;

        const params = [normalizedWords, normalizedCompact];
        let queryText = `
            SELECT
                codclien,
                razclien,
                localidad,
                codpais,
                codrepre,
                CASE
                    WHEN ${nifExpression} = $2 OR ${codeExpression} = $2 THEN 0
                    ELSE 1
                END AS match_priority
            FROM clientes
            WHERE ${buildActiveClientFilter()}
              AND (
                    ${nameExpression} LIKE '%' || $1 || '%'
                 OR ${nifExpression} LIKE '%' || $2 || '%'
                 OR ${codeExpression} LIKE '%' || $2 || '%'
              )
        `;

        if (normalizedLocalidad) {
            params.push(normalizedLocalidad);
            queryText += ` AND ${localityExpression} LIKE '%' || $${params.length} || '%'`;
        }

        params.push(safeLimit);
        queryText += `
            ORDER BY match_priority ASC, razclien ASC, localidad ASC NULLS LAST
            LIMIT $${params.length}
        `;

        const runQuery = () => pool.query(queryText, params);
        const isTransientConnectionError = (error) => {
            const code = String(error?.code || '').toUpperCase();
            const message = String(error?.message || '');

            return ['ECONNRESET', 'EPIPE', '57P01', '57P02', '57P03'].includes(code)
                || /connection terminated|connection closed|socket hang up/i.test(message);
        };

        try {
            const { rows } = await runQuery();
            return rows;
        } catch (error) {
            if (isTransientConnectionError(error)) {
                console.warn('PostgreSQL cerró la conexión durante checkExisting; reintentando una vez...');

                try {
                    const { rows } = await runQuery();
                    return rows;
                } catch (retryError) {
                    console.error('Error checking existing clients after retry:', retryError);
                    throw new Error('Error checking existing clients');
                }
            }

            console.error('Error checking existing clients:', error);
            throw new Error('Error checking existing clients');
        }
    }

    static async userCanAccessClient({ targetCodclien, codrepres, codclien, client = pool }) {
        if (codrepres === undefined && codclien === undefined) {
            return true;
        }

        if (hasEmptyCodrepresFilter(codrepres) || hasEmptyCodclienFilter(codclien)) {
            return false;
        }

        let queryText = `
            SELECT 1
            FROM clientes
            WHERE codclien = $1
        `;
        const params = [String(targetCodclien || '').trim()];

        queryText = addCodclienFilter({ queryText, params, codclien });
        queryText = addCodrepresFilter({ queryText, params, codrepres });
        queryText += ' LIMIT 1';

        const { rows } = await client.query(queryText, params);
        return rows.length > 0;
    }

    static async getBillingHistory(codclien, { canViewHInvoices = false } = {}) {
        // Endpoint legado: desde el 12-11-2026 las H/HH requieren permiso.
        // Las facturas anteriores se mantienen visibles; no mostrar series vacías.
        // Solo se puede filtrar cuando la fuente 'facturacion' expone su serie.
        const allSeries = canViewHInvoices === true;
        try {
            if (!allSeries) {
                const { rows: columns } = await pool.query(`
                    SELECT column_name FROM information_schema.columns
                    WHERE table_schema = current_schema() AND table_name = 'facturacion'
                      AND column_name = 'codserfacventa'
                `);
                if (columns.length === 0) {
                    const error = new Error('La fuente de facturación no identifica las series.');
                    error.code = 'CLIENT_BILLING_SERIES_UNAVAILABLE';
                    throw error;
                }
            }
            const queryText = `
                SELECT fecha, importe, dt1, dt2, dt3
                FROM facturacion f
                WHERE f.codclien = $1
                  ${allSeries ? '' : `AND (UPPER(BTRIM(COALESCE(f.codserfacventa::text, ''))) NOT IN ('H', 'HH', '')
                      OR (UPPER(BTRIM(COALESCE(f.codserfacventa::text, ''))) IN ('H', 'HH')
                          AND f.fecha::date < DATE '2026-11-12'))`}
                ORDER BY fecha DESC
            `;
            const { rows } = await pool.query(queryText, [codclien]);
            return rows;
        } catch (error) {
            if (error.code === 'CLIENT_BILLING_SERIES_UNAVAILABLE') throw error;
            console.error('Error fetching billing history:', error);
            throw new Error('Error fetching billing history');
        }
    }

    static async getById({ codclien, client = pool }) {
        const { rows } = await client.query(
            `
                SELECT * 
                FROM clientes
                WHERE codclien = $1
            `,
            [codclien]
        );

        return rows.length > 0 ? rows[0] : null;
    }

    static async getByCodclien({ codclien }) {
        try {
            const { rows } = await pool.query(
                `
                    SELECT * 
                    FROM clientes
                    WHERE codclien = $1
                `,
                [codclien]
            );

            return rows.length > 0 ? rows[0] : null;
        } catch (error) {
            console.error('Error fetching client:', error);
            throw new Error('Error fetching client');
        }
    }

    static async create({ input }) {
        const {
            marcar,
            codclien,
            razclien,
            nif,
            cp,
            direccion,
            localidad,
            codpais,
            tlfno,
            codgesti,
            codtarifa,
            codforpago,
            imppedvalorados,
            impalbvalorados,
            email,
            codrepre,
            comision,
            nrb,
            asegurado,
            idcp,
            codriesgo,
            impriesgo,
            portes,
            tipportes,
            dadobaja,
            codctacontab,
            codiva,
            forenvio,
            commanual,
            bloqueado,
            fecalta,
            permitiralbsinpedido,
            reqconfirpartrabajo,
            codtippersona,
            impprenetos,
            trabajaconre,
            codprovi,
            excluirbloqdoccobrosvencidospendientes,
        } = input;

        const { rows } = await pool.query(
            `
                INSERT INTO clientes (
                    marcar,
                    codclien,
                    razclien,
                    nif,
                    cp,
                    direccion,
                    localidad,
                    codpais,
                    tlfno,
                    codgesti,
                    codtarifa,
                    codforpago,
                    imppedvalorados,
                    impalbvalorados,
                    email,
                    codrepre,
                    comision,
                    nrb,
                    asegurado,
                    idcp,
                    codriesgo,
                    impriesgo,
                    portes,
                    tipportes,
                    dadobaja,
                    codctacontab,
                    codiva,
                    forenvio,
                    commanual,
                    bloqueado,
                    fecalta,
                    permitiralbsinpedido,
                    reqconfirpartrabajo,
                    codtippersona,
                    impprenetos,
                    trabajaconre,
                    codprovi,
                    excluirbloqdoccobrosvencidospendientes
                )
                VALUES (
                    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                    $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
                    $21, $22, $23, $24, $25, $26, $27, $28, $29, $30,
                    $31, $32, $33, $34, $35, $36, $37, $38
                )
                RETURNING *;
            `,
            [
                marcar,
                codclien,
                razclien,
                nif,
                cp,
                direccion,
                localidad,
                codpais,
                tlfno,
                codgesti,
                codtarifa,
                codforpago,
                imppedvalorados,
                impalbvalorados,
                email,
                codrepre,
                comision,
                nrb,
                asegurado,
                idcp,
                codriesgo,
                impriesgo,
                portes,
                tipportes,
                dadobaja,
                codctacontab,
                codiva,
                forenvio,
                commanual,
                bloqueado,
                fecalta,
                permitiralbsinpedido,
                reqconfirpartrabajo,
                codtippersona,
                impprenetos,
                trabajaconre,
                codprovi,
                excluirbloqdoccobrosvencidospendientes,
            ]
        );

        return rows[0];
    }

    static async update({ codclien, input, allowRepresentativeChange = false }) {
        const keys = Object.keys(input);

        if (keys.length === 0) {
            return null;
        }

        // Defensa en profundidad: la validación del controlador no es suficiente.
        // Los identificadores SQL no se pueden parametrizar como los valores.
        // Solo permitimos columnas conocidas y nunca modificamos el código del cliente.
        const editable = new Set(CLIENT_FIELDS.filter((field) =>
            field !== 'codclien' && (allowRepresentativeChange || field !== 'codrepre')
        ));
        if (keys.some((key) => !editable.has(key))) {
            throw new Error('Se han proporcionado campos no autorizados para editar el cliente.');
        }

        const fields = keys
            .map((key, index) => `"${key}" = $${index + 2}`)
            .join(', ');

        const values = Object.values(input);

        const { rows } = await pool.query(
            `
                UPDATE clientes
                SET ${fields}
                WHERE codclien = $1
                RETURNING *;
            `,
            [codclien, ...values]
        );

        return rows[0] || null;
    }

    static async delete({ codclien }) {
        const { rows } = await pool.query(
            `
                DELETE FROM clientes 
                WHERE codclien = $1 
                RETURNING *;
            `,
            [codclien]
        );

        return rows[0] || null;
    }

    static async getByProvince({ codprovi, codrepres, codclien }) {
        if (hasEmptyCodrepresFilter(codrepres) || hasEmptyCodclienFilter(codclien)) {
            return [];
        }

        try {
            let queryText = `
                SELECT *
                FROM clientes
                WHERE codprovi = $1
                  AND ${buildActiveClientFilter()}
            `;
            const params = [codprovi];

            queryText = addCodclienFilter({ queryText, params, codclien });
            queryText = addCodrepresFilter({ queryText, params, codrepres });
            queryText += ' ORDER BY localidad';

            const { rows } = await pool.query(queryText, params);
            return rows;
        } catch (error) {
            console.error('Error fetching clients by province:', error);
            throw new Error('Error fetching clients by province');
        }
    }

    static async getClientsWithBilling({ limit, offset, order = 'DESC', codpais, codprovi, query, status, codrepres, codclien, cliente, canViewHInvoices = false }) {
        if (hasEmptyCodrepresFilter(codrepres) || hasEmptyCodclienFilter(codclien)) {
            return [];
        }
        const safeOrder = ['ASC', 'DESC'].includes(String(order).toUpperCase())
            ? String(order).toUpperCase() : 'DESC';
        const { queryText: whereSql, params } = buildClientWhere({ codpais, codprovi, query, status, codrepres, codclien, cliente });
        const queryText = `
            SELECT c.codclien, c.razclien, c.localidad, c.email,
                COALESCE(SUM(${buildClientOrderAmountSql('p')}), 0) AS total_billing,
                (SELECT MAX(v.fecha) FROM visitas v
                 WHERE v.cliente_id = c.codclien AND v.estado = 'completada') AS "ultimaVisita"
            FROM clientes c
            LEFT JOIN pedventa p ON c.codclien = p.codclien
                ${canViewHInvoices ? '' : `AND ${buildOrderHInvoiceExclusionSql('p')}`}
            ${whereSql}
            GROUP BY c.codclien, c.razclien, c.localidad, c.email
            ORDER BY total_billing ${safeOrder}, c.codclien ASC
            LIMIT $${params.length + 1}
            OFFSET $${params.length + 2}
        `;
        params.push(Number(limit), Number(offset));
        try {
            const { rows } = await pool.query(queryText, params);
            return rows;
        } catch (error) {
            console.error('Error fetching clients with billing:', error);
            throw new Error('Error fetching clients with billing');
        }
    }

    static async getPendingOrdersByClient({ codclien }) {
        try {
            const { rows } = await pool.query(
                `
                    SELECT
                        COALESCE(pl.canal, p.canal) AS canal,
                        COALESCE(pl.codserpedventa, p.codserpedventa) AS codserpedventa,
                        COALESCE(pl.npedventa, p.npedventa) AS npedventa,
                        COALESCE(pl.linea, p.linea) AS linea,
                        COALESCE(pl.codclien, p.codclien) AS codclien,
                        COALESCE(pl.fecha, p.fecha) AS fecha,
                        COALESCE(pl.fecentre, p.fecentre) AS fecentre,
                        COALESCE(pl.codprodu, p.codprodu) AS codprodu,
                        COALESCE(NULLIF(TRIM(pl.desprodu), ''), NULLIF(TRIM(p.desprodu), '')) AS desprodu,
                        NULLIF(TRIM(COALESCE(pl.referencia, '')), '') AS referencia,
                        COALESCE(pl.cantidad, p.cantidad, 0) AS cantidad,
                        COALESCE(pl.precio, p.precio, 0) AS precio,
                        COALESCE(pl.importe, p.importe, 0) AS importe,
                        COALESCE(pl.dt1, p.dt1, 0) AS dt1,
                        COALESCE(pl.dt2, p.dt2, 0) AS dt2,
                        COALESCE(pl.dt3, p.dt3, 0) AS dt3,
                        UPPER(COALESCE(pl.linservi, '')) AS linservi
                    FROM pedventa_linea pl
                    LEFT JOIN pedventa p
                        ON COALESCE(p.canal, '') = COALESCE(pl.canal, '')
                       AND COALESCE(p.codserpedventa, '') = COALESCE(pl.codserpedventa, '')
                       AND COALESCE(p.npedventa::text, '') = COALESCE(pl.npedventa::text, '')
                       AND COALESCE(p.linea::text, '') = COALESCE(pl.linea::text, '')
                       AND COALESCE(p.codclien, '') = COALESCE(pl.codclien, '')
                    WHERE COALESCE(pl.codclien, p.codclien) = $1
                      AND UPPER(COALESCE(pl.linservi, '')) = 'P'
                    ORDER BY
                        COALESCE(pl.fecha, p.fecha) DESC NULLS LAST,
                        COALESCE(pl.npedventa, p.npedventa) DESC NULLS LAST,
                        COALESCE(pl.linea, p.linea) ASC NULLS LAST
                `,
                [codclien]
            );

            return rows;
        } catch (error) {
            console.error('Error fetching pending orders by client:', error);
            throw new Error('Error fetching pending orders by client');
        }
    }

    static async getResumenPorPais(ejercicio) {
        try {
            const result = await pool.query(
                `
                    SELECT 
                        UPPER(c.codpais) AS codpais, 
                        COUNT(DISTINCT p.codclien) AS clientes,
                        COALESCE(
                            SUM(
                                CAST(COALESCE(p.importe, 0) AS numeric) *
                                (1 - CAST(COALESCE(p.dt1, 0) AS numeric) / 100.0) *
                                (1 - CAST(COALESCE(p.dt2, 0) AS numeric) / 100.0) *
                                (1 - CAST(COALESCE(p.dt3, 0) AS numeric) / 100.0)
                            ), 0
                        ) AS facturacion_total
                    FROM clientes c
                    INNER JOIN pedventa p ON c.codclien = p.codclien
                    WHERE c.codpais IS NOT NULL
                      AND p.ejercicio = $1
                    GROUP BY UPPER(c.codpais)
                `,
                [ejercicio.toString()]
            );

            const resumen = {};

            for (const row of result.rows) {
                resumen[row.codpais] = {
                    clientes: parseInt(row.clientes, 10),
                    facturacion_total: parseFloat(row.facturacion_total),
                };
            }

            return resumen;
        } catch (error) {
            console.error('Error en getResumenPorPais:', error);
            throw new Error('Error al obtener el resumen por país');
        }
    }

    static async getResumenPorProvincias(anio) {
        try {
            const result = await pool.query(
                `
                    SELECT 
                        c.codprovi AS provincia, 
                        COUNT(DISTINCT p.codclien) AS clientes,
                        COALESCE(
                            SUM(
                                CAST(COALESCE(p.importe, 0) AS numeric) *
                                (1 - CAST(COALESCE(p.dt1, 0) AS numeric) / 100.0) *
                                (1 - CAST(COALESCE(p.dt2, 0) AS numeric) / 100.0) *
                                (1 - CAST(COALESCE(p.dt3, 0) AS numeric) / 100.0)
                            ), 0
                        ) AS facturacion_total
                    FROM clientes c
                    INNER JOIN pedventa p ON c.codclien = p.codclien
                    WHERE c.codprovi IS NOT NULL
                      AND p.ejercicio = $1
                    GROUP BY c.codprovi
                `,
                [anio]
            );

            const resumen = {};

            for (const row of result.rows) {
                resumen[row.provincia] = {
                    clientes: parseInt(row.clientes, 10),
                    facturacion_total: parseFloat(row.facturacion_total),
                };
            }

            return resumen;
        } catch (error) {
            console.error('Error en getResumenPorProvincias:', error);
            throw new Error('Error al obtener el resumen por provincia');
        }
    }
}