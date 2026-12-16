const catalogPortuguese = Object.freeze({
  "Libros": "Livros",
  "Perchas": "Cabides",
  "Todos": "Todos",
  "Con stock": "Com stock",
  "Sin stock": "Sem stock",
  "Por fabricar": "Por fabricar",
  "Por servir": "Por expedir",
  "Por recibir": "Por receber",
  "Obsoletos": "Obsoletos",
  "Referencia": "Referência",
  "Descripción": "Descrição",
  "En stock (almacén 00)": "Em stock (armazém 00)",
  "Por servir (almacén 00)": "Por expedir (armazém 00)",
  "Por fabricar (todos almacenes)": "Por fabricar (todos os armazéns)",
  "Catálogo": "Catálogo",
  "CATÁLOGOS · EXPORTACIÓN": "CATÁLOGOS · EXPORTAÇÃO",
  "Fecha de exportación": "Data de exportação",
  "Tipo seleccionado": "Tipo selecionado",
  "Todos los tipos": "Todos os tipos",
  "Marca": "Marca",
  "Todas": "Todas",
  "Estado": "Estado",
  "Búsqueda": "Pesquisa",
  "Sin filtro": "Sem filtro",
  "Incluidos": "Incluídos",
  "Excluidos": "Excluídos",
  "RESUMEN DE PRODUCTOS": "RESUMO DE PRODUTOS",
  "Cantidad": "Quantidade",
  "Total de artículos": "Total de artigos",
  "Notas": "Notas",
  "En stock / Por servir": "Em stock / Por expedir",
  "Datos del almacén 00": "Dados do armazém 00",
  "Suma de todos los almacenes (incluido 01)": "Soma de todos os armazéns (incluindo o 01)",
  "Celdas vacías": "Células vazias",
  "No hay dato registrado; no equivalen a cero": "Não existem dados registados; não equivalem a zero",
  "Origen": "Origem",
  "Datos de Catálogos de Stock+ (solo lectura)": "Dados dos catálogos do Stock+ (só de leitura)",
  "Resumen": "Resumo",
  "Catálogos Stock+": "Catálogos Stock+",
  "Inventario de muestrarios": "Inventário de amostras"
});
export const catalogExportLabel = (language, text) => language === "pt" ? (catalogPortuguese[text] ?? text) : text;

// Exportación de catálogos de solo lectura: usa exactamente las cantidades
// agregadas que ya muestra la pantalla (almacén 00 / fabricación global).
// xlsx-js-style ya es una dependencia del backend; no se necesita instalar nada.
const GRUPOS = [
  { key: 'libros', sheet: 'Libros' },
  { key: 'carre', sheet: 'Carré Game' },
  { key: 'perchas', sheet: 'Perchas' },
];
const MARCAS = { ARE: 'Arena', BAS: 'Bassari', HAR: 'Harbour', FLA: 'Flamenco', CJM: 'CJM' };
const ESTADOS = {
  todos: 'Todos', disponibles: 'Con stock', 'sin-stock': 'Sin stock',
  fabricacion: 'Por fabricar', servir: 'Por servir', recepcion: 'Por recibir',
  obsoletos: 'Obsoletos',
};
const CABECERAS = [
  'Referencia',
  'Descripción',
  'En stock (almacén 00)',
  'Por servir (almacén 00)',
  'Por fabricar (todos almacenes)',
];

// Evita que contenido procedente del ERP se interprete como fórmula al abrir el Excel.
const excelText = (value) => {
  const text = String(value ?? '').replace(/\u0000/g, '');
  return /^[\s]*[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
};
const excelNumber = (value, registrado = true) => {
  if (!registrado || value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};
const nombreTipo = (tipo) => GRUPOS.find((grupo) => grupo.key === tipo)?.sheet || 'Catálogo';

export function catalogoExcelRow(producto) {
  return [
    excelText(producto.codprodu),
    excelText(producto.desprodu),
    excelNumber(producto.stockactual, producto.stock_registrado),
    excelNumber(producto.canpenservir, producto.stock_registrado),
    excelNumber(producto.canpenfabri, producto.fabricacion_registrada),
  ];
}

const cabeceraStyle = {
  font: { name: 'Aptos', bold: true, color: { rgb: 'FFFFFF' }, sz: 11 },
  fill: { patternType: 'solid', fgColor: { rgb: '233B54' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border: { bottom: { style: 'thin', color: { rgb: 'CCD6E0' } } },
};
const tituloStyle = {
  font: { name: 'Aptos Display', sz: 17, bold: true, color: { rgb: '233B54' } },
};

function anadirHojaDatos(XLSX, libro, nombre, productos, t) {
  const data = [CABECERAS.map(t), ...productos.map(catalogoExcelRow)];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [
    { wch: 21 }, { wch: 50 }, { wch: 24 },
    { wch: 26 }, { wch: 33 },
  ];
  ws['!rows'] = [{ hpt: 40 }];
  ws['!autofilter'] = { ref: `A1:E${Math.max(2, data.length)}` };
  for (let col = 0; col < CABECERAS.length; col += 1) {
    const addr = XLSX.utils.encode_cell({ r: 0, c: col });
    ws[addr].s = cabeceraStyle;
  }
  // Las referencias se conservan como texto, incluidos los ceros iniciales.
  // Las columnas de cantidades permanecen numéricas, pero sin dato se dejan vacías.
  for (let row = 1; row < data.length; row += 1) {
    for (let col = 2; col <= 4; col += 1) {
      const cell = ws[XLSX.utils.encode_cell({ r: row, c: col })];
      if (cell && cell.t === 'n') cell.z = '#,##0.00';
    }
  }
  XLSX.utils.book_append_sheet(libro, ws, nombre);
}

function contarResumen(productos) {
  // Solo una pasada por la exportación, manteniendo las mismas condiciones
  // de pertenencia, disponibilidad y obsolescencia que el resumen previo.
  const resultado = { libros: 0, carre: 0, perchas: 0, disponibles: 0, obsoletos: 0 };
  for (const item of productos) {
    if (item.categoria === 'libros') resultado.libros += 1;
    if (item.categoria === 'carre') resultado.carre += 1;
    if (item.categoria === 'perchas') resultado.perchas += 1;
    if (item.stock_registrado && Number(item.stockactual) > 0) resultado.disponibles += 1;
    if (item.obsoleto) resultado.obsoletos += 1;
  }
  return resultado;
}

function anadirResumen(XLSX, libro, productos, filtros, incluirObsoletos, fecha, t) {
  const totales = contarResumen(productos);
  const datos = [
    [t('CATÁLOGOS · EXPORTACIÓN'), ''],
    [t('Fecha de exportación'), fecha],
    [t('Tipo seleccionado'), filtros.tipo === 'todos' ? t('Todos los tipos') : t(nombreTipo(filtros.tipo))],
    [t('Marca'), MARCAS[filtros.marca] || filtros.marca || t('Todas')],
    [t('Estado'), t(ESTADOS[filtros.estado] || 'Todos')],
    [t('Búsqueda'), excelText(filtros.buscar) || t('Sin filtro')],
    [t('Obsoletos'), incluirObsoletos ? t('Incluidos') : t('Excluidos')],
    ['', ''],
    [t('RESUMEN DE PRODUCTOS'), t('Cantidad')],
    [t('Total de artículos'), productos.length],
    [t('Libros'), totales.libros],
    ['Carré Game', totales.carre],
    [t('Perchas'), totales.perchas],
    [t('Con stock'), totales.disponibles],
    [t('Obsoletos'), totales.obsoletos],
    ['', ''],
    [t('Notas'), ''],
    [t('En stock / Por servir'), t('Datos del almacén 00')],
    [t('Por fabricar'), t('Suma de todos los almacenes (incluido 01)')],
    [t('Celdas vacías'), t('No hay dato registrado; no equivalen a cero')],
    [t('Origen'), t('Datos de Catálogos de Stock+ (solo lectura)')],
  ];
  const ws = XLSX.utils.aoa_to_sheet(datos);
  ws['!cols'] = [{ wch: 38 }, { wch: 64 }];
  ws['!rows'] = [{ hpt: 32 }];
  if (ws.A1) ws.A1.s = tituloStyle;
  for (const r of [8, 16]) {
    const cell = ws[XLSX.utils.encode_cell({ r, c: 0 })];
    if (cell) cell.s = cabeceraStyle;
  }
  ws['!autofilter'] = undefined;
  XLSX.utils.book_append_sheet(libro, ws, t('Resumen'));
}

export async function crearLibroCatalogos(productos, filtros, incluirObsoletos, options = {}) {
  const XLSX = options.xlsx || (await import('xlsx-js-style')).default;
  const t = (text) => catalogExportLabel(options.language, text);
  const fecha = options.fecha || new Intl.DateTimeFormat(options.language === 'pt' ? 'pt-PT' : 'es-ES', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Madrid',
  }).format(new Date());
  const libro = XLSX.utils.book_new();
  libro.Props = { Title: t('Catálogos Stock+'), Subject: t('Inventario de muestrarios'), Author: 'Stock+' };
  anadirResumen(XLSX, libro, productos, filtros, incluirObsoletos, fecha, t);
  // Exportaciones generales y filtradas tienen siempre las mismas dos pestañas.
  anadirHojaDatos(XLSX, libro, t('Todos'), productos, t);
  return XLSX.write(libro, { bookType: 'xlsx', type: 'buffer', compression: true });
}
