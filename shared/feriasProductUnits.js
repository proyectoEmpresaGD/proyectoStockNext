/** Tipos ERP contrastados con el catálogo de StockReact y el maestro de productos. */
const UNIT_TYPES = new Set(['103','105','106','107','108','109']); // Papel, percha, libro, cutting, quality, carré.
const SAMPLE_FAMILIES = new Set(['074','115','300']); // Muestrarios, muestras, colección muestrarios.
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const SAMPLE_DESCRIPTION = /\b(?:QUALITY|QUEALITY|CUTTING|SQUARE\s+SAMPLE|CARRE\s+GAME|LIBROS?|PERCHAS?|MUESTRARIOS?|MUESTRAS?)\b/;
export function fairProductUnit(productType, description='', productFamily='') {
  const type=normalize(productType);
  // Hay muestras catalogadas excepcionalmente como tipo 101; sus datos de
  // familia o descripción explícita prevalecen para no vender la muestra por metros.
  if(UNIT_TYPES.has(type)||SAMPLE_FAMILIES.has(normalize(productFamily))||SAMPLE_DESCRIPTION.test(normalize(description)))return 'ud';
  return type==='101'?'m':''; // Otros artículos sin clasificación: elección manual.
}

/** Revisar borradores anteriores sin reinterpretar cantidades o precios en una unidad distinta. */
export function reconcileFairDraftUnits(draft, products) {
  const byCode = new Map(products.map(p => [String(p.code ?? '').trim().toUpperCase(), p]));
  const unitCorrections = [];
  const lines = draft.lines.map(line => {
    const product = byCode.get(String(line.code).trim().toUpperCase());
    if (!product) return line;
    const productType = String(product.productType ?? '').trim();
    const productFamily=String(product.productFamily ?? '').trim();
    const description=typeof product.description==='string'?product.description:line.description;
    const expected = fairProductUnit(productType,description,productFamily);
    if (!expected || expected === line.unit) return {...line, productType, productFamily, description};
    if (line.quantity !== '' || line.agreedPrice !== '') unitCorrections.push(line.code);
    return {...line, productType, productFamily, description, unit:expected, quantity:'', agreedPrice:''};
  });
  return {draft:{...draft,lines},unitCorrections};
}
