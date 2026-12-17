

import pool from '../../db/pool.js';
import { loadProductFilterOptions } from '../../services/productFilterOptions.js';

export class ProductModel {
  static async getAll({ CodFamil, CodSubFamil, limit = 20, offset = 0 }) {
    let query = `
    SELECT 
      p.*,
      i.ficadjunto AS "imageBuena"
    FROM productos p
    LEFT JOIN imagenesproductoswebp i
      ON i.codprodu = p.codprodu
      AND i.codclaarchivo = 'PRODUCTO_BUENA'
  `;

    const params = [];

    if (CodFamil) {
      query += ' WHERE p."codfamil" = $1';
      params.push(CodFamil);
    }

    if (CodSubFamil) {
      if (params.length > 0) {
        query += ' AND p."codsubfamil" = $2';
      } else {
        query += ' WHERE p."codsubfamil" = $1';
      }
      params.push(CodSubFamil);
    }

    query += `
    ORDER BY i.fecftpmod DESC NULLS LAST, i.fecultmod DESC NULLS LAST
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  `;

    params.push(limit * 2, offset);

    try {
      const { rows } = await pool.query(query, params);

      const validProducts = rows.filter(product => (
        !/^(LIBRO|PORTADA|SET|KIT|COMPOSICION ESPECIAL|COLECCIÓN|ALFOMBRA|ANUNCIADA|MULETON|ATLAS|QUALITY SAMPLE|PERCHA|ALQUILER|CALCUTA C35|TAPILLA|LÁMINA|ACCESORIOS MUESTRARIOS|CONTRAPORTADA|ALFOMBRAS|AGARRADERAS|ARRENDAMIENTOS INTRACOMUNITARIOS|\d+)/i.test(product.desprodu) &&
        !/(FUERA DE COLECCION)/i.test(product.desprodu) &&
        !/(FUERA DE COLECCIÓN)/i.test(product.desprodu) &&
        ['ARE', 'FLA', 'CJM', 'HAR', 'BAS', 'CTL'].includes(product.codmarca)
      ));

      return validProducts.slice(0, limit);
    } catch (error) {
      console.error('Error fetching products:', error);
      throw new Error('Error fetching products');
    }
  }

  static async getById({ id }) {
    const query = `
      SELECT 
        p.*,
        i.ficadjunto AS "imageBuena"
      FROM productos p
      LEFT JOIN imagenesproductoswebp i
        ON i.codprodu = p.codprodu
      WHERE p.codprodu = $1
      ORDER BY
        CASE
          WHEN i.codclaarchivo = 'PRODUCTO_BUENA' THEN 1
          WHEN i.codclaarchivo = 'PRODUCTO_BAJA' THEN 2
          ELSE 3
        END,
        i.fecftpmod DESC NULLS LAST,
        i.fecultmod DESC NULLS LAST
      LIMIT 1
    `;

    const { rows } = await pool.query(query, [id]);
    return rows.length > 0 ? rows[0] : null;
  }

  static async search({ query, limit = 20, offset = 0, includeCatalogFields = false, activeOnly = false }) {
    try {
      const tokens = String(query || '').trim().split(/\s+/).filter(Boolean);

      let whereClause = '';
      const values = [];

      if (tokens.length > 0) {
        whereClause = tokens.map((token, index) => {
          values.push(`%${token}%`);
          const extra = includeCatalogFields
            ? ` OR COALESCE(p.coleccion,'') ILIKE $${index + 1} OR COALESCE(p.codmarca,'') ILIKE $${index + 1} OR (CASE UPPER(BTRIM(p.codmarca::text)) WHEN 'ARE' THEN 'Arena' WHEN 'BAS' THEN 'Bassari' WHEN 'FLA' THEN 'Flamenco' WHEN 'HAR' THEN 'Harbour' WHEN 'CJM' THEN 'CJM' ELSE '' END) ILIKE $${index + 1}`
            : '';
          return `(COALESCE(p."desprodu", '') ILIKE $${index + 1} OR p.codprodu::text ILIKE $${index + 1}${extra})`;
        }).join(' AND ');
      }

      if (activeOnly) whereClause = [whereClause, "COALESCE(UPPER(BTRIM(p.obsoleto::text)), '') <> 'S'"].filter(Boolean).join(' AND ');
      values.push(String(query || '').trim(), limit, offset);
      const exactParam = values.length - 2;
      const limitParam = values.length - 1;
      const offsetParam = values.length;

      const searchQuery = `
      SELECT 
        p.*,
        i.ficadjunto AS "imageBuena"
      FROM productos p
      LEFT JOIN LATERAL (
        SELECT ficadjunto, fecftpmod FROM imagenesproductoswebp
        WHERE codprodu = p.codprodu AND codclaarchivo = 'PRODUCTO_BUENA'
        ORDER BY fecftpmod DESC NULLS LAST, fecultmod DESC NULLS LAST, ficadjunto
        LIMIT 1
      ) i ON TRUE
      ${whereClause ? `WHERE ${whereClause}` : ''}
      ORDER BY CASE WHEN UPPER(BTRIM(p.codprodu::text)) = UPPER($${exactParam}) THEN 0 ELSE 1 END,
        i.fecftpmod DESC NULLS LAST, p.codprodu
      LIMIT $${limitParam} OFFSET $${offsetParam}
    `;

      const { rows } = await pool.query(searchQuery, values);
      return rows;

    } catch (error) {
      console.error('Error searching products:', error);
      throw new Error('Error searching products');
    }
  }

  static async getByCodFamil(codfamil) {
    try {
      const { rows } = await pool.query('SELECT * FROM productos WHERE "codfamil" = $1;', [codfamil]);
      return rows;
    } catch (error) {
      console.error('Error fetching products by codfamil:', error);
      throw new Error('Error fetching products by codfamil');
    }
  }

  static async getFilters() {
    try {
      return await loadProductFilterOptions(pool);
    } catch (error) {
      console.error('Error fetching filters:', error);
      throw new Error('Error fetching filters');
    }
  }

  static async filter(filters) {
    let query = 'SELECT * FROM productos WHERE 1=1';
    const params = [];
    let index = 1;

    if (filters.brand && filters.brand.length > 0) {
      query += ` AND "codmarca" = ANY($${index++})`;
      params.push(filters.brand);
    }

    if (filters.color && filters.color.length > 0) {
      query += ` AND "colorprincipal" = ANY($${index++})`;
      params.push(filters.color);
    }

    if (filters.collection && filters.collection.length > 0) {
      query += ` AND "coleccion" = ANY($${index++})`;
      params.push(filters.collection);
    }

    if (filters.fabricType && filters.fabricType.length > 0) {
      query += ` AND "tipo" = ANY($${index++})`;
      params.push(filters.fabricType);
    }

    if (filters.fabricPattern && filters.fabricPattern.length > 0) {
      query += ` AND "estilo" = ANY($${index++})`;
      params.push(filters.fabricPattern);
    }

    if (filters.tonalidad && filters.tonalidad.length > 0) {
      query += ` AND "tonalidad" = ANY($${index++})`;
      params.push(filters.tonalidad);
    }

    if (filters.martindale && filters.martindale.length > 0) {
      query += ` AND "martindale" = ANY($${index++})`;
      params.push(filters.martindale);
    }

    if (filters.uso && filters.uso.length > 0) {
      query += ` AND "uso" = ANY($${index++})`;
      params.push(filters.uso);
    }

    try {
      const { rows } = await pool.query(query, params);
      return rows;
    } catch (error) {
      console.error('Error filtering products:', error);
      throw new Error('Error filtering products');
    }
  }

  static async getLibrosExcluyendoTapillaYAcc() {
    try {
      const query = `
        SELECT *
        FROM productos
        WHERE desprodu ILIKE '%libro%'
          AND desprodu NOT ILIKE '%tapilla%'
          AND codmarca <> 'ACC'
      `;
      const { rows } = await pool.query(query);
      return rows;
    } catch (error) {
      console.error('Error fetching filtered libros:', error);
      throw new Error('Error fetching filtered libros');
    }
  }

  static async getLibrosByMarca({ codmarca }) {
    try {
      const query = `
        SELECT *
        FROM productos
        WHERE "codmarca" = $1
          AND (
            "desprodu" ILIKE '%LIBRO%'
            OR "desprodu" ILIKE '%carre game%'
          )
          AND "desprodu" NOT ILIKE '%TAPILLA%'
      `;

      const { rows } = await pool.query(query, [codmarca]);
      return rows;
    } catch (error) {
      console.error('Error fetching libros by marca:', error);
      throw new Error('Error fetching libros by marca');
    }
  }

  static async filterByMarcaAndFilter({ codmarca, filter }) {
    try {
      let query;
      const values = [codmarca];

      if (filter === 'LIBRO' && codmarca === 'HAR') {
        query = `
          SELECT * FROM productos
          WHERE "codmarca" = $1 
            AND ("desprodu" ILIKE '%LIBRO%' OR "desprodu" ILIKE '%CARRE GAME%')
            AND "codmarca" != 'ACC' 
            AND "desprodu" NOT ILIKE '%tapilla%'
        `;
      } else {
        query = `
          SELECT * FROM productos
          WHERE "codmarca" = $1 
            AND "desprodu" ILIKE $2
            AND "codmarca" != 'ACC' 
            AND "desprodu" NOT ILIKE '%tapilla%'
        `;
        values.push(`%${filter}%`);
      }

      const { rows } = await pool.query(query, values);
      return rows;
    } catch (error) {
      console.error('Error filtering products by marca and filter:', error);
      throw new Error('Error filtering products by marca and filter');
    }
  }

  static async getProductCount({ CodFamil, CodSubFamil }) {
    let query = 'SELECT COUNT(*) FROM productos';
    const params = [];

    if (CodFamil) {
      query += ' WHERE "codfamil" = $1';
      params.push(CodFamil);
    }

    if (CodSubFamil) {
      if (params.length > 0) {
        query += ' AND "codsubfamil" = $2';
      } else {
        query += ' WHERE "codsubfamil" = $1';
      }
      params.push(CodSubFamil);
    }

    try {
      const { rows } = await pool.query(query, params);
      return parseInt(rows[0].count, 10);
    } catch (error) {
      console.error('Error fetching product count:', error);
      throw new Error('Error fetching product count');
    }
  }

  static async getEtiquetaLibroById({ id }) {
    try {
      const query = `
        SELECT 
          codprodu AS "code",
          desprodu AS "description",
          codmarca AS "brand",
          tonalidad AS "color",
          ancho AS "width",
          composicion AS "composition",
          calidad AS "quality",
          martindale AS "martindale",
          uso AS "usage",
          tipo AS "fabricType",
          estilo AS "fabricPattern",
          colorprincipal AS "primaryColor",
          coleccion AS "collection",
          direcciontela
        FROM productos 
        WHERE "codprodu" = $1
      `;
      const { rows } = await pool.query(query, [id]);
      return rows.length > 0 ? rows[0] : null;
    } catch (error) {
      console.error('Error fetching etiqueta libro data:', error);
      throw new Error('Error fetching etiqueta libro data');
    }
  }

  static async getEntradasByDate({ date }) {
    try {
      const query = `
        SELECT s.*, p.desprodu
        FROM stock s
        JOIN productos p ON s.codprodu = p.codprodu
        WHERE CAST(s.fecultmod AS date) = $1
          AND s.cancompra > 0
          AND p.desprodu NOT ILIKE '%CUTTING%'
          AND p.desprodu NOT ILIKE '%QUALITY SAMPLE%'
          AND p.desprodu NOT ILIKE '%PORTES%'
      `;
      const { rows } = await pool.query(query, [date]);
      return rows;
    } catch (error) {
      console.error('Error fetching entradas:', error);
      throw new Error('Error fetching entradas');
    }
  }
}
