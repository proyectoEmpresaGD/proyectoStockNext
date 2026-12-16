import { readFile } from 'node:fs/promises';
import { buildReportPdf } from './reportVisuals.js';
import { documentLabel, documentTerritory, commercialDocumentChart } from './reportDocumentLanguage.js';
import { commercialChartDescriptions, commercialReadingGuide } from '../../shared/reportChartDescriptions.js';
import { reportYearVariance, varianceReadingNote } from '../../shared/reportYearVariance.js';

const PRODUCT_LOGOS = {ARE:['Arena','logoArena (1).png'],BAS:['Bassari','LOGO BASSARI negro.png'],FLA:['Flamenco','logoFlamenco (1).png'],HAR:['Harbour','logoHarbour (1).png'],CJM:['CJM','CJM marca negro.png']};
async function productLogos(rows) {
  const codes=new Set(rows.filter(r=>Number(r.lineas)>0).map(r=>r.marca));
  return (await Promise.all(Object.entries(PRODUCT_LOGOS).filter(([code])=>codes.has(code)).map(async ([, [name,file]])=>{
    try { const data=await readFile(new URL(`../assets/report-logos/${encodeURIComponent(file)}`,import.meta.url));
      return {name,data:`data:image/png;base64,${data.toString('base64')}`,width:data.readUInt32BE(16),height:data.readUInt32BE(20)};
    } catch { return null; }
  }))).filter(Boolean);
}

/** Formato de lectura: no sustituye el Excel con el detalle íntegro.
 * La instancia report proviene del mismo loader autorizado que el Excel. */
export async function createCommercialPdf(report, options = {}) {
  const { filters, rows = [], summary = {} } = report;
  const english = report.documentLanguage === 'en';
  const label = v => documentLabel(v, report.documentLanguage);
  const geo = filters.type === 'paises' || filters.type === 'provincias';
  const products = filters.type.startsWith('articulos_');
  const titles = {
    cartera: 'Mi cartera comercial', analisis_clientes: 'Análisis de clientes', evolucion: 'Evolución de clientes',
    sin_facturacion: 'Clientes sin facturación', principales: 'Principales clientes',
    paises: 'Facturación por países', provincias: 'Facturación por provincias',
    articulos_pais: 'Más vendidos por país y marca', articulos_provincia: 'Más vendidos por provincia y marca', articulos_cliente: 'Más vendidos por cliente y marca',
  };
  const countryClients = report.mode === 'clientes_pais';
  const provinceClients = report.mode === 'clientes_provincia';
  const detailedTerritory = countryClients || provinceClients;
  const selectedProvinceLabel = report.representativeRows?.[0]?.etiqueta || `${(report.documentLanguage === 'pt' ? 'província' : english?'province':'provincia')} ${filters.provincia}`;
  const chartMetric = products ? 'cantidad' : 'importe';
  const graph = commercialReportChartItems(report);
  const chartHelp = commercialDocumentChart(report, commercialChartDescriptions(report));
  const monthly = geo ? (report.monthly || []).map(m => ({label:m.mes,actual:Number(m.actual),anterior:Number(m.anterior)})) : [];
  // PDF ejecutivo: solo los 4-5 datos necesarios para interpretar el gráfico.
  const preferred = products ? ['marcas','articulos','referenciasNuevas','referenciasSinActividadActual']
    : geo ? ['facturacionActual','facturacionAnterior','clientesCartera',
      'clientesConFacturasActual','clientesConFacturasAnterior','clientesSinFacturacionAmbos']
    : filters.type === 'analisis_clientes' ? ['facturacionActual','facturacionAnterior','variacionFacturacion','clientesConCaida']
    : filters.type === 'evolucion' ? ['variacionFacturacion','clientesDescienden','clientesCrecen','facturacionActual']
    : filters.type === 'sin_facturacion' ? ['variacionFacturacion','clientesSinFacturacionActual','facturacionAnterior']
    : filters.type === 'principales' ? ['variacionFacturacion','facturacionActual','top5PesoPositivo','clientes']
    : ['variacionFacturacion','clientes','facturacionActual','facturacionAnterior'];
  const entries = preferred.filter(key => typeof summary[key] === 'number').map(key => [key, summary[key]]);
  if (filters.type === 'analisis_clientes') entries.unshift(['Clientes del resultado', report.totalRows ?? rows.length]);
  if (geo) {
    const rate = reportYearVariance(summary.facturacionActual, summary.facturacionAnterior, { partial: summary.totalesParciales });
    if (rate !== null) entries.splice(Math.min(2, entries.length), 0, ['variacionFacturacion', rate]);
  }
  // Evitar porcentajes finales si faltan importes en CDI.
  if (summary.totalesParciales) for (let i = entries.length-1; i>=0; i--)
    if (['variacionFacturacion','variacionImporteLineas'].includes(entries[i][0])) entries.splice(i,1);
  if (summary.totalesParciales) entries.unshift(['Estado del informe: cifras parciales', (report.documentLanguage === 'pt' ? `Verificar ${summary.facturasSinImporte} faturas sem valor` : english?`Check ${summary.facturasSinImporte} invoices without amounts`:`Revisar ${summary.facturasSinImporte} facturas sin importe`)]);
  const readableSummaryNames = {
    clientes: 'Clientes de tu cartera', clientesCartera: 'Clientes de la cartera',
    clientesConFacturasActual: 'Cartera con facturas en período actual',
    clientesConFacturasAnterior: 'Cartera con facturas en período anterior',
    clientesSinFacturacionActual: 'Cartera sin factura en período actual',
    clientesSinFacturacionAnterior: 'Cartera sin factura en período anterior',
    clientesSinFacturacionAmbos: 'Cartera sin factura en ambos períodos',
    clientesConFacturas: 'Clientes que tienen facturas', clientesPropios: 'Clientes del representante principal',
    clientesSubrepresentantes: 'Clientes de representantes del equipo',
    facturacionActual: 'Facturación del período seleccionado',
    facturacionAnterior: 'Facturación en las mismas fechas del año anterior',
    variacionFacturacion: 'Variación de facturación (%)',
    variacionImporteLineas: 'Variación de artículos facturados (%)',
    importeLineasAnterior: 'Importe de artículos del año anterior',
    clientesSinFacturacionActual: 'Clientes sin facturas durante el período',
    clientesDescienden: 'Clientes cuya facturación ha bajado', clientesConCaida: 'Clientes con menos facturación que el año anterior',
    clientesCrecen: 'Clientes cuya facturación ha subido',
    top5PesoPositivo: 'Peso de los cinco principales clientes (%)',
    grupos: products ? 'Grupos de artículos' : 'Países o provincias con clientes',
    gruposConFacturas: 'Países o provincias que han facturado',
    documentos: 'Número de facturas del período',
    articulos: 'Referencias con documentos actuales', marcas: 'Marcas con documentos actuales',
    referenciasNuevas: 'Referencias solo en el período actual', referenciasSinActividadActual: 'Referencias solo en el período anterior',
    gruposMarca: 'Grupos de marca', cantidadLineas: 'Líneas de artículos facturados',
    importeLineas: 'Importe de las líneas de artículos facturados',
    facturasSinImporte: 'Facturas pendientes de revisar: sin importe',
    facturasSinImporteActual: 'Facturas sin importe del período seleccionado',
    facturasSinImporteAnterior: 'Facturas sin importe del año anterior',
  };
  // PDF ejecutivo: cantidades netas de mayor magnitud, con signo; Excel conserva el detalle.
  const productRows = products ? [...rows].sort((a,b) => {
    const aQty = Number(a.unidades || 0);
    const bQty = Number(b.unidades || 0);
    // La tabla ejecutiva debe coincidir con el ranking firmado del gráfico:
    // primero magnitud neta, después ventas frente a devoluciones a igual magnitud.
    return Math.abs(bQty) - Math.abs(aQty) || bQty - aQty ||
      String(a.articulo).localeCompare(String(b.articulo), 'es');
  }) : [];
  // El PDF es una hoja ejecutiva: muestra el resultado principal, no un volcado del ERP.
  const meetingRows = [...rows].sort((a,b) => filters.type === 'analisis_clientes'
    ? filters.ordenClientes === 'nombre' ? String(a.cliente).localeCompare(String(b.cliente),'es')
      : filters.ordenClientes === 'ultima' ? String(b.ultima_fecha || '').localeCompare(String(a.ultima_fecha || ''))
      : filters.ordenClientes === 'caidas' ? Number(a.diferencia || 0)-Number(b.diferencia || 0)
      : filters.ordenClientes === 'crecimiento' ? Number(b.diferencia || 0)-Number(a.diferencia || 0)
      : Number(b.actual || 0)-Number(a.actual || 0)
    : filters.type === 'evolucion' ? Number(a.diferencia || 0)-Number(b.diferencia || 0)
    : filters.type === 'sin_facturacion' ? Number(b.anterior || 0)-Number(a.anterior || 0)
    : Number(b.actual || 0)-Number(a.actual || 0));
  const mainRows = products ? productRows.map(r => ({
    articulo: `${r.articulo} · ${r.descripcion || r.articulo}`, marca: r.marcaNombre || label('Sin marca registrada'),
    territorio: filters.type !== 'articulos_cliente' ? documentTerritory(r,filters.type,report.documentLanguage,r.etiqueta || r.pais) : undefined,
    valor: Number(filters.orden === 'cantidad' ? r.unidades : r.importe),
    actual: Number(r.importe || 0), anterior: Number(r.importeAnterior || 0), variacion: r.importeVariacion ?? null,
    cantidadActual: Number(r.unidades || 0), cantidadAnterior: Number(r.unidadesAnterior || 0),
    variacionCantidad: r.unidadesVariacion ?? null,
  })) : meetingRows.map(r => ({
    nombre: geo ? (detailedTerritory ? r.cliente : documentTerritory(r,filters.type,report.documentLanguage,r.etiqueta)) : r.cliente,
    representante: r.representanteNombre || '', estado: label(r.estado || ''), actual: Number(r.actual || 0),
    anterior: Number(r.anterior || 0), diferencia: Number(r.diferencia || 0),
    peso: r.pesoPositivo, variacion: (summary.totalesParciales || r.importeParcial || r.facturasSinImporte) ? null : r.variacion ?? null, 
  }));
  const productMetricCols = [{key:'cantidadActual',label:'Cantidad actual'},{key:'cantidadAnterior',label:'Cant. anterior'},{key:'variacionCantidad',label:'Var. cantidad (%)'}];
  const cols = products
    ? (filters.type !== 'articulos_cliente'
      ? [{key:'territorio',label:filters.type === 'articulos_provincia' ? 'Provincia' : 'País'},{key:'marca',label:'Marca'},{key:'articulo',label:'Artículo'},...productMetricCols]
      : [{key:'marca',label:'Marca'},{key:'articulo',label:'Artículo'},...productMetricCols])
    : geo
      ? [{key:'nombre',label:detailedTerritory?'Cliente':'Territorio'},{key:'actual',label:'Actual'},{key:'anterior',label:'Anterior'},{key:'diferencia',label:'Cambio'},{key:'variacion',label:'Variación (%)'}]
      : filters.type === 'sin_facturacion'
        ? [{key:'nombre',label:'Cliente sin facturas'},{key:'representante',label:'Representante'},{key:'anterior',label:'Año anterior'},{key:'variacion',label:'Variación (%)'}]
        : filters.type === 'analisis_clientes'
          ? [{key:'nombre',label:'Cliente'},{key:'anterior',label:'Año anterior'},{key:'actual',label:'Actual'},{key:'diferencia',label:'Cambio'},{key:'variacion',label:'Variación (%)'},{key:'estado',label:'Situación'}]
        : filters.type === 'principales'
          ? [{key:'nombre',label:'Cliente'},{key:'actual',label:'Facturación'},{key:'anterior',label:'Año anterior'},{key:'variacion',label:'Variación (%)'}]
          : [{key:'nombre',label:'Cliente'},{key:'actual',label:'Actual'},{key:'anterior',label:'Año anterior'},{key:'diferencia',label:'Cambio'},{key:'variacion',label:'Variación (%)'}];
  const buffer = await buildReportPdf({
    title: detailedTerritory ? `${(report.documentLanguage === 'pt' ? 'Clientes de' : english?'Customers in':'Clientes de')} ${provinceClients ? selectedProvinceLabel : `${(report.documentLanguage === 'pt' ? 'país' : english?'country':'país')} ${filters.pais}`}` : label(titles[filters.type] || 'Informe comercial'),
    documentLanguage:report.documentLanguage, translateLabel:label,
    period:`${filters.from} ${english?'to':'a'} ${filters.to}`,
    scope:(filters.cartera === 'propia' ? ((report.documentLanguage === 'pt' ? 'Apenas o representante selecionado, com faturas autorizadas e carteira atual. São respeitadas as restrições de acesso H/HH.' : english ? 'Selected representative only, with authorized invoices and current portfolio. H/HH access rules apply.' : 'Solo el representante seleccionado, con facturas autorizadas y cartera actual. Se respetan las restricciones H/HH.')) : label('Cartera actual y facturas de vendedores autorizados, incluidos los subrepresentantes permitidos. Se respetan las series H/HH.')) + (filters.type === 'analisis_clientes' ? ` ${english?'Country':'País'}: ${filters.pais || ((report.documentLanguage === 'pt' ? 'Todos' : english?'All':'Todos'))}. ${(report.documentLanguage === 'pt' ? 'Atividade' : english?'Activity':'Actividad')}: ${label(({todos:'Todos',cartera:'Cartera actual',activos:'Con facturas',inactivos:'Sin facturas',perdidos:'Sin facturas actuales, con anteriores',nuevos:'Solo facturas actuales',crecen:'En crecimiento',descienden:'En descenso'})[filters.actividad] || 'Todos')}.` : '') + (products ? ` ${english?'Country':'País'}: ${filters.pais || ((report.documentLanguage === 'pt' ? 'Todos os autorizados' : english?'All authorized':'Todos los autorizados'))}. ${(report.documentLanguage === 'pt' ? 'Província (Espanha)' : english?'Province (Spain)':'Provincia (España)')}: ${filters.provincia ? documentTerritory({provincia:filters.provincia}, 'provincias', report.documentLanguage, report.provinceName || filters.provincia) : ((report.documentLanguage === 'pt' ? 'Sem restrição' : english?'No restriction':'Sin restricción'))}.` : ''),
    summary:entries.map(([key,value])=>[label(readableSummaryNames[key] || key.replace(/([A-Z])/g,' $1')),value]),
    summaryLimit: geo ? entries.length : undefined, // Todos los indicadores de actividad, también con totales parciales.
    chart: products && chartMetric === 'importe' && report.brandCharts?.length ? report.brandCharts : graph,
    chartTitle:products && chartMetric === 'importe' ? label(filters.type==='articulos_cliente'?'Facturación por marca del cliente':'Facturación por marca y país') : (report.documentLanguage === 'pt' ? chartHelp.mainTitle : english?chartHelp.mainTitle:commercialChartTitle(report)), monthly,
    chartDescription:products ? label('Cantidad neta del período actual. Compara únicamente referencias con la misma unidad de medida.') : chartHelp.easy,
    monthlyDescription:chartHelp.monthly ? `${chartHelp.monthlyEasy} ${chartHelp.comparison}` : '',
    rows:mainRows, columns:cols.map(c=>({...c,label:label(c.label)})), metric:chartMetric, detailLimit:10, brandLogos:products ? await productLogos(rows) : [],
    auditRows: (report.missingInvoices || []).map(r => ({
      territorio:geo?documentTerritory(r,filters.type,report.documentLanguage,r.territorio):r.territorio, cliente:r.cliente || r.clienteCodigo, clienteCodigo:r.clienteCodigo,
      representante:r.representanteNombre || r.representante, origen:label(r.origenCartera),
      factura:[r.serie,r.numero].filter(Boolean).join('-') || label('Sin numeración'),
      detalle:`${r.fecha} · ${label(r.periodo)}`,
    })),
    auditColumns: [{key:'territorio',label:'Territorio'},{key:'cliente',label:'Cliente'},
      {key:'representante',label:'Representante'}, {key:'factura',label:'Factura'},
      {key:'detalle',label:'Fecha / período'}].map(c=>({...c,label:label(c.label)})),
    auditTotal: Number(summary.facturasSinImporte || 0),
    auditIncomplete: !!report.missingDetailsIncomplete,
    interpretation: label(products ? 'Revisa qué marcas y artículos destacan. Usa el Excel para consultar el resto de referencias.'
      : geo ? 'Compara los territorios o clientes con más facturación y observa la evolución mensual.'
      : filters.type === 'sin_facturacion' ? 'Contacta primero con los clientes que compraron el año pasado y todavía no han facturado.'
      : filters.type === 'analisis_clientes' ? 'Revisa los clientes que más aportan a la cartera y los que han reducido sus ventas frente al año anterior.'
      : filters.type === 'evolucion' ? 'Revisa los clientes con mayor bajada antes de la próxima reunión comercial.'
      : 'Revisa los clientes que más aportan a tu cartera y su evolución.'),
    readingTips:[...(products ? [['Cómo leer el informe','Referencias por marca, cantidades actuales y comparativa anual.']] : commercialReadingGuide(report).slice(0,1)), ['Variación frente al año anterior',varianceReadingNote]].map(pair=>pair.map(label)),
    limitations:(products ? label('Las cantidades corresponden a ventas facturadas autorizadas. Los portes se excluyen. No se suman cantidades de referencias con unidades distintas. El Excel contiene todo el detalle.') : (report.documentLanguage === 'pt' ? `Os valores provêm de faturas emitidas ou dos respetivos artigos. Não representam recebimentos nem lucro. As vendas em moedas diferentes não são automaticamente convertidas. O país provém da ficha atual do cliente; as vendas são atribuídas ao representante da fatura. Este PDF apresenta os principais resultados; o Excel contém todos os registos autorizados.${summary.totalesParciales ? ' IMPORTANTE: existem faturas sem valor indicado. Não foi somado nenhum valor desconhecido: os totais são PARCIAIS. Consulte as faturas assinaladas e verifique-as no CDI.' : ''}` : english ? `Figures come from issued invoices or their product lines. They do not represent cash collected or profit. Sales in different currencies are not automatically converted. Country is taken from the current customer record; sales are attributed to the representative on the invoice. This PDF shows the main results; Excel contains every authorized record.${summary.totalesParciales ? ' IMPORTANT: some invoices have no amount. No unknown amounts have been added: totals are PARTIAL. Check the indicated invoices in CDI.' : ''}` : `Las cifras proceden de facturas emitidas o de sus artículos. No significan dinero cobrado ni beneficio. Las ventas en distintas monedas no se convierten automáticamente. El país procede de la ficha actual del cliente; las ventas se atribuyen al representante de la factura. Este PDF muestra los resultados principales; el Excel contiene todos los registros permitidos.${summary.totalesParciales ? ' IMPORTANTE: algunas facturas no tienen importe informado. No se ha sumado ningún importe desconocido: los totales son PARCIALES. Consulta las facturas señaladas y revísalas en CDI.' : ''}`)) + ((filters.arturoRules || filters.rafaelRules) ? ((report.documentLanguage === 'pt' ? ' A afetação territorial utiliza a localização da fatura; os filtros e grupos utilizam a ficha atual do cliente. Os representantes partilhados e as zonas reatribuídas a Rafael podem constar de ambos os relatórios para períodos históricos; não some os relatórios individuais para obter o total geral. Os relatórios de produtos incluem apenas as cinco marcas oficiais.' : english ? ' Territorial eligibility uses the invoice location; report groups and filters use the current customer record. Shared representatives and territories reassigned to Rafael can appear in both reports for historical periods; do not add the individual reports to obtain the overall total. Product reports cover only the five official brands.' : ' La atribución territorial usa la ubicación de la factura; los filtros y grupos usan la ficha actual del cliente. Los representantes compartidos y las zonas reasignadas a Rafael pueden figurar en ambos informes de períodos históricos; no sumes sus informes individuales para obtener el total general. Los informes de productos solo incluyen las cinco marcas oficiales.')) : '') + (filters.arturoRules ? ((report.documentLanguage === 'pt' ? ' Arturo Hidalgo: as regras de representantes e províncias mudam em 01/09/2026; excluem-se GEI, H/HH e portes. As regras fora de janeiro–outubro de 2026 são provisórias.' : english ? ' Arturo Hidalgo: historical representative and province rules change on 1 September 2026; GEI, H/HH and freight are excluded. Rules outside January–October 2026 are provisional.' : ' Arturo Hidalgo: las reglas de representantes y provincias cambian el 01/09/2026; se excluyen GEI, H/HH y portes. Las reglas fuera de enero–octubre de 2026 son provisionales.')) : '') + (filters.rafaelRules ? ((report.documentLanguage === 'pt' ? ' Rafael García: carteira atual durante todo o período e na comparação anterior, incluindo Mata (010) e Javier Navarro (023). Excluem-se Málaga, GEI, os dois códigos da Buccara e portes; H/HH segue as regras gerais de acesso.' : english ? ' Rafael García: current team and territory rules apply to the full selected period and prior-year comparison, including Mata (010) and Javier Navarro (023). Málaga, GEI, both Buccara client codes and freight are excluded; H/HH follows existing access rules.' : ' Rafael García: cartera actual durante todo el período y la comparativa anterior, incluyendo a Mata (010) y Javier Navarro (023). Se excluyen Málaga, GEI, los dos códigos de Buccara y portes; H/HH sigue las reglas generales de acceso.')) : ''),
  },options);
  return {buffer,filename:`CJM_Comercial_${filters.type}_${filters.from}_${filters.to}${filters.type === 'analisis_clientes' && filters.pais ? `_${filters.pais}` : ''}${products && filters.provincia ? `_ES_${filters.provincia}` : ''}${(report.documentLanguage === 'pt' ? '_pt' : english?'_en':'')}.pdf`};
}

export function commercialChartTitle(report){
  switch(report.filters.type){
    case 'analisis_clientes': return commercialChartDescriptions(report).mainTitle;
    case 'evolucion': return 'Mayor variación de facturación por cliente';
    case 'sin_facturacion':return 'Facturación anterior de clientes sin facturas actuales';
    case 'articulos_pais': case 'articulos_provincia': case 'articulos_cliente': return 'Top 10 · referencias por cantidad neta';
    case 'paises':return report.mode==='clientes_pais'?'Facturación por cliente del país':'Facturación por país';
    case 'provincias':return report.mode==='clientes_provincia'?'Facturación por cliente de la provincia':'Facturación por provincia';
    default:return 'Principales clientes por facturación';
  }
}
export function commercialReportChartItems(report){
  const {filters, rows=[]}=report;
  let items;
  if(filters.type==='analisis_clientes') {
    const mode = commercialChartDescriptions(report).clientChartMode;
    const key = mode === 'sales' ? 'actual' : mode === 'previous' ? 'anterior' : 'diferencia';
    items = rows.map(r => ({label:r.cliente,value:Number(r[key] || 0)}));
    if (mode === 'loss') items = items.filter(r=>r.value<0).sort((a,b)=>a.value-b.value);
    else if (mode === 'growth') items = items.filter(r=>r.value>0).sort((a,b)=>b.value-a.value);
    else if (mode === 'difference') items.sort((a,b)=>Math.abs(b.value)-Math.abs(a.value));
    else items.sort((a,b)=>b.value-a.value);
  }
  else if(filters.type==='evolucion') items=rows.map(r=>({label:r.cliente,value:Number(r.diferencia||0)})).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value));
  else if(filters.type==='sin_facturacion') items=rows.map(r=>({label:r.cliente,value:Number(r.anterior||0)})).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value));
  else if(filters.type.startsWith('articulos_')) {
    // No excluir abonos: los gráficos de pantalla, Excel y PDF deben reflejar su signo.
    items=rows.filter(r=>Number(r.unidades)!==0).map(r=>({label:`${r.articulo} · ${filters.type==='articulos_cliente' ? (r.cliente_codigo || r.cliente || '') : (filters.type==='articulos_provincia' ? documentTerritory(r,filters.type,report.documentLanguage,r.etiqueta || r.provincia || 'Sin provincia asignada') : (r.pais || ''))} · ${r.marcaNombre || documentLabel('Sin marca',report.documentLanguage)}${r.descripcion && r.descripcion!==r.articulo ? ` · ${r.descripcion}` : ''}`,value:Number(r.unidades)}));
    items.sort((a,b)=>Math.abs(b.value)-Math.abs(a.value) || b.value-a.value || a.label.localeCompare(b.label,'es'));
  } else {
    items=rows.map(r=>({label: ['paises','provincias'].includes(filters.type)?(r.cliente||documentTerritory(r,filters.type,report.documentLanguage,r.etiqueta)):r.cliente,value:Number(r.actual||0)}));
    items.sort((a,b)=>['principales','cartera'].includes(filters.type)?b.value-a.value:Math.abs(b.value)-Math.abs(a.value));
  }
  return items.slice(0,filters.type.startsWith('articulos_') ? 10 : 12);
}
