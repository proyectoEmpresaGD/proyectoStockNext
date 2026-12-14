const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const textFields = ['codigo', 'cliente_codigo', 'cliente', 'articulo', 'descripcion', 'marca', 'marcaNombre', 'pais', 'provincia', 'etiqueta', 'representante', 'representanteNombre', 'estado', 'origenCartera'];
const numberOrNull = value => value == null || String(value).trim() === '' || !Number.isFinite(Number(value)) ? null : Number(value);

// Solo se exploran filas que ya devolvió el endpoint autorizado. No cambia
// los totales, los gráficos ni los filtros de descarga del informe original.
export function exploreCommercialRows(rows, { query = '', brand = '', order = 'original', products = false, territory = '', reference = '', trend = 'all' } = {}) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const selected = rows.filter(row => {
    if (brand && row.marca !== brand) return false;
    if (reference && row.articulo !== reference) return false;
    if (territory && (row.etiqueta || 'Sin asignar') !== territory) return false;
    if (trend !== 'all') {
      const current = numberOrNull(row[products ? 'unidades' : 'actual']);
      const previous = numberOrNull(row[products ? 'unidadesAnterior' : 'anterior']);
      if (current === null || previous === null || (!products && (row.importeParcial || row.facturasSinImporte))) return false;
      if (trend === 'up' && current <= previous) return false;
      if (trend === 'down' && current >= previous) return false;
      if (trend === 'equal' && current !== previous) return false;
    }
    if (!terms.length) return true;
    const haystack = normalize(textFields.map(field => row[field]).join(' '));
    return terms.every(term => haystack.includes(term));
  });
  if (order === 'original') return selected;
  if (order === 'name') return selected.sort((a,b) => String(a.descripcion || a.cliente || a.etiqueta || '').localeCompare(String(b.descripcion || b.cliente || b.etiqueta || ''), 'es'));
  const field = products ? { current:'unidades', previous:'unidadesAnterior', change:'unidadesVariacion' }[order] : { current:'actual', previous:'anterior', change:'variacion' }[order];
  if (!field && order !== 'decline') return selected;
  const sortField = field || (products ? 'unidadesVariacion' : 'variacion');
  return selected.sort((a,b) => {
    const x = numberOrNull(a[sortField]), y = numberOrNull(b[sortField]);
    if (x === null) return y === null ? 0 : 1;
    if (y === null) return -1;
    return order === 'decline' ? x - y : y - x;
  });
}

// La distribución se basa en referencias distintas por marca y territorio;
// nunca suma metros, piezas u otras unidades de medida diferentes.
export function productCoverage(rows, field = 'marcaNombre') {
  const groups = new Map();
  for (const row of rows) {
    if (!row.articulo || Number(row.lineas || 0) <= 0) continue;
    const label = row[field] || 'Sin asignar';
    if (!groups.has(label)) groups.set(label, new Set());
    groups.get(label).add(`${row.marca}\u0000${row.articulo}`);
  }
  return [...groups].map(([label, refs]) => ({label, value:refs.size})).sort((a,b)=>b.value-a.value || a.label.localeCompare(b.label,'es'));
}

// País no admite un filtro provincial en la interfaz; cliente conserva su ayuda de búsqueda.
export function commercialProvinceFilter(type, country, province) {
  if (type === 'provincias' || type === 'articulos_provincia') return province || '';
  if (type === 'articulos_cliente' && (!country || country === 'ES')) return province || '';
  return '';
}
