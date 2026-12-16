import { portugueseReportLabel } from '../../shared/reportPortuguese.js';
import { clientReportLabel, clientReportChartEnglish, clientReportChartPortuguese } from './clientReportLanguage.js';

// Translate generated labels only. Never apply this to customer names, product
// references/descriptions, representative names, or unstructured ERP fields.
const english = Object.freeze({
  'Importe bruto sin informar en CDI':'Gross amount missing in CDI',
  'Artículos facturados por provincia':'Invoiced products by province','Más vendidos por provincia y marca':'Best sellers by province and brand','Sin provincia asignada':'No assigned province','Sin país asignado':'No assigned country',
  '¿De quién son estos datos?':'Whose data are these?',
  'La cartera se obtiene de los clientes asignados actualmente. Las ventas se obtienen del representante de cada factura, incluidos tus subrepresentantes autorizados. Se respetan los permisos explícitos por cliente.':'The portfolio is based on currently assigned customers. Sales are attributed to the representative on each invoice, including authorized team representatives. Explicit customer permissions apply.',
  '¿Cómo empiezo?':'How do I start?', 'Abre «Resumen» para ver toda tu cartera y después «Clientes» para comprobar cuánto ha facturado cada uno.':'Open “Summary” to view your portfolio, then “Customers” to see sales by customer.',
  '¿Qué es «Cartera propia»?':'What is “Own portfolio”?','Son los clientes asignados directamente al representante. «Subrepresentante» indica clientes de otra persona de su equipo autorizado.':'Customers assigned directly to the representative. “Team representative” identifies customers of another member of the authorized team.',
  '¿Qué clientes debo revisar?':'Which customers should I review?', 'Empieza por las diferencias negativas más importantes: son los clientes cuya facturación ha bajado más en valor. Una bajada no significa necesariamente que hayan dejado de comprar.':'Start with the largest negative differences: these customers have the largest sales declines by value. A decline does not necessarily mean they stopped buying.',
  '¿Qué significa «sin facturación»?':'What does “without invoices” mean?', 'El cliente no tiene facturas en el período actual. Puede haber comprado antes o tener pedidos sin facturar; no significa que se haya dado de baja.':'The customer has no invoices in the current period. They may have bought previously or have unbilled orders; this does not mean they are inactive.',
  '¿Para qué sirve el importe anterior?':'What is the previous amount used for?', 'Indica cuánto facturó ese cliente en las mismas fechas del año pasado. Ayuda a priorizar el seguimiento.':'Shows customer sales for the same dates last year and helps prioritize follow-up.',
  '¿Qué significa «Peso (%)»?':'What does “Share (%)” mean?', 'Muestra qué parte de la suma de importes positivos aportó cada cliente. No es un porcentaje de beneficio.':'Shows the share of total positive amounts contributed by each customer, not profit margin.',
  'Si elijo «Todos los países»':'If I select “All countries”','Obtendré el total facturado por los clientes de cada país, sin listar todos los clientes juntos.':'Shows total customer sales for each country without listing individual customers.',
  'Si elijo un país':'If I select a country','Veré sus clientes uno por uno, cuánto ha facturado cada uno y su representante. Los clientes sin facturas también aparecen.':'Shows each customer, their sales and representative, including customers without invoices.',
  'Veré un total por cada provincia española donde haya clientes de mi cartera. No se incluyen otros países.':'Shows totals for each Spanish province with customers in my portfolio. Other countries are excluded.',

  'Todos':'All','Cambio respecto al año anterior':'Change from last year','Clientes con facturas el año pasado, pero no ahora':'Customers with invoices last year but not now',
  'Cartera actual y facturas de vendedores autorizados, incluidos los subrepresentantes permitidos. Se respetan las series H/HH.':'Current portfolio and invoices from authorized sales representatives, including assigned team representatives. H/HH series restrictions apply.',
  'Cómo utilizar este archivo':'How to use this file','Empieza por «Resumen», mira el gráfico para localizar lo más importante y consulta «Detalle» o «Clientes» para ver a quién corresponde cada importe.':'Start with the summary, review the chart and open the detail or customer sheet to see which customer each amount relates to.',
  '¿Qué estoy viendo?':'What am I seeing?', 'Referencias de artículos facturados, agrupadas por marca y mercado o cliente. No incluye pedidos pendientes ni portes.':'Invoiced product references grouped by brand and market or customer. Pending orders and freight are excluded.',

  'Facturación por país':'Sales by country','Facturación por provincia':'Sales by province',
  'Facturación por países':'Sales by country','Facturación por provincias':'Sales by province',
  'Artículos facturados por país':'Invoiced products by country','Artículos facturados por cliente':'Invoiced products by customer',
  'Detalle':'Detail','Evolución mensual':'Monthly trend','Por representante':'By representative',
  'Evolución representantes':'Representative trends','Actividad clientes':'Customer activity','Clientes sin facturas':'Customers without invoices',
  'Criterios':'Criteria','Gráfico mensual':'Monthly chart','Gráfico artículos':'Product chart',
  'Estos son los resultados principales. Consulta «Criterios» para saber qué significa cada cifra.':'Key results. See “Criteria” to understand each figure.',
  'Cada fila es un cliente del territorio elegido. Actual = fechas elegidas; Anterior = mismas fechas del año pasado.':'Each row is a customer in the selected territory. Current = selected dates; previous = same dates last year.',
  'Cada fila es un país o provincia. Los importes corresponden a facturas de representantes autorizados.':'Each row is a country or province. Amounts relate to invoices of authorized representatives.',
  'Cada fila identifica una referencia, su marca y sus cantidades facturadas.':'Each row identifies a product reference, its brand and invoiced quantities.',
  'Compara el importe facturado de cada mes con el mismo mes del año anterior. Diferencia = Actual menos Anterior.':'Compares monthly sales with the same month last year. Difference = current minus previous.',
  'Atribuye ventas al representante de cada factura. Los clientes de cartera con facturas se calculan por existencia de documentos autorizados, no por su importe; también se muestran los que no han facturado en ninguno de los dos períodos.':'Sales are attributed to the representative on each invoice. Portfolio customers with invoices are counted by the existence of authorized documents, not their amounts; customers without invoices in either period are also shown.',
  'Cada fila compara un mes de un representante autorizado con el mismo mes del ejercicio anterior.':'Each row compares a month for an authorized representative with the same month last year.',
  'Detalle de los clientes de cartera del territorio seleccionado: con facturas por período y sin facturas en los dos. Un abono o importe cero cuenta como factura.':'Portfolio customer detail for the selected territory: customers with invoices per period and without invoices in either. A credit note or zero-amount invoice counts as an invoice.',
  'Relación de clientes inactivos únicamente del país o provincia seleccionado. Una factura de importe cero o un abono sí cuentan como actividad.':'Inactive customers in the selected country or province only. A zero-amount invoice or credit note counts as activity.',
  'Estas facturas necesitan revisión: no tienen importe informado y no se han sumado al total. El informe se marca PARCIAL.':'These invoices require review: their amounts are missing and have not been included in the total. The report is marked PARTIAL.',
  'Empieza aquí si tienes dudas: encontrarás qué significa cada cifra, cómo comparar y qué revisar.':'Start here for explanations of the figures, comparisons and checks.',
  '¿Qué veo?':'What am I seeing?', 'Los clientes del territorio elegido y cuánto factura cada uno.':'Customers in the selected territory and their sales.',
  'La facturación por país o provincia según el representante de cada factura.':'Sales by country or province based on the representative on each invoice.',
  'Las marcas y artículos que más han vendido a los clientes seleccionados.':'The top-selling brands and products for the selected customers.',
  '¿De quién son estas ventas?':'Whose sales are these?',
  'De las facturas de representantes autorizados y sus subordinados, con los permisos de cliente aplicables. Se incluye la facturación de clientes dados de baja o reasignados. Si interviene más de un representante, aparece un desglose separado.':'Invoices from authorized representatives and their assigned team, subject to customer permissions. Sales to inactive or reassigned customers are included. A separate breakdown is shown if more than one representative is involved.',
  '¿Qué fechas se comparan?':'Which dates are compared?', '¿Cómo leer la variación (%)?':'How should I read the change (%)?',
  '¿Cómo interpretar un cambio?':'How should I interpret a change?',
  'Cambio = facturación actual menos facturación del mismo período del año pasado. Si es negativo, se ha facturado menos. Los abonos también reducen el importe.':'Change = current sales minus sales in the same period last year. A negative value means lower sales. Credit notes also reduce the amount.',
  '¿Qué significa más vendido?':'What does top-selling mean?',
  'El ranking muestra las referencias con más cantidad facturada. Comprueba sus unidades de medida antes de compararlas.':'The ranking shows references with the highest invoiced quantities. Check their units of measure before comparing them.',
  'El ranking muestra las referencias con mayor importe facturado. Más importe no significa necesariamente más unidades vendidas.':'The ranking shows references with the highest invoiced amounts. Higher amounts do not necessarily mean more units sold.',
  'Detectar qué clientes del territorio conviene visitar o recuperar.':'Identify customers in the territory to visit or win back.',
  'Identificar los mercados que crecen y los que necesitan seguimiento.':'Identify growing markets and those requiring follow-up.',
  'Saber qué marcas y referencias tienen más salida y preparar la acción comercial.':'Identify the best-selling brands and references and plan sales activities.',
  '¿Por qué puede ser parcial?':'Why can it be partial?', 'Si una factura no tiene importe, los totales se marcan como parciales y la factura aparece en «Facturas sin importe».':'If an invoice has no amount, totals are marked as partial and the invoice appears in “Invoices without amounts”.',
  'Se utiliza la ubicación actual del cliente. La facturación no es dinero cobrado; no se convierten monedas.':'The current customer location is used. Sales do not mean cash collected; currencies are not converted.',
  'Las cantidades solo son comparables si utilizan la misma unidad de medida. Solo se incluyen artículos de Arena, Bassari, Flamenco, Harbour y CJM; se excluyen portes.':'Quantities are comparable only if they use the same unit of measure. Only Arena, Bassari, Flamenco, Harbour and CJM products are included; freight is excluded.',
  'Permisos':'Permissions','Se aplican las restricciones de cartera y de series H/HH configuradas para el usuario.':'The user’s configured portfolio and H/HH series restrictions apply.',
  '¿Cómo interpretar la actividad de cartera?':'How should I interpret portfolio activity?',
  'Con facturas = clientes de la cartera actual con al menos una factura autorizada del representante en el período señalado, aunque sea un abono o de importe cero. Sin facturas en ambos = sin ninguna factura autorizada en los dos períodos.':'With invoices = current portfolio customers with at least one authorized representative invoice in the indicated period, even a credit note or zero amount. Without invoices in either = no authorized invoice in either period.',
  'Clientes del territorio':'Customers in territory','Territorios con clientes':'Territories with customers','Facturación del período':'Sales in the period',
  'Cambio frente al año anterior':'Change from previous year','Variación frente al año anterior (%)':'Year-on-year change (%)',
  'Cartera con facturas en el período':'Portfolio with invoices in period','Cartera con facturas año anterior':'Portfolio with invoices last year','Cartera sin facturas ambos períodos':'Portfolio without invoices in either period',
  'AVISO: facturas sin importe':'WARNING: invoices without amounts','Dato para la reunión':'Key information','Facturación mes a mes · comparación anual':'Monthly sales · year-on-year comparison',
  'Representante responsable':'Responsible representative','Facturación actual':'Current sales','País / Provincia':'Country / Province','Clientes de la cartera':'Portfolio customers',
  'Marcas con documentos actuales':'Brands with current documents','Referencias con documentos actuales':'References with current documents',
  'Referencias solo en el período actual':'References only in current period','Referencias solo en el período anterior':'References only in previous period',
  'Marca':'Brand','Referencia':'Reference','Artículo':'Product','Cantidad actual':'Current quantity','Cantidad anterior':'Previous quantity','Variación cantidad (%)':'Quantity change (%)',
  'Top 10 · referencias por cantidad neta':'Top 10 · references by net quantity','Cantidad del período actual por referencia y territorio. Comparar solo unidades de medida iguales.':'Current-period quantity by reference and territory. Compare only identical units of measure.',
  'Criterio':'Criterion','No se suman cantidades de referencias con distintas medidas.':'Quantities of references with different units of measure are not added together.',
  'Sin facturas ambos períodos':'Without invoices in either period','País / Cliente':'Country / Customer','Mes':'Month','Diferencia':'Difference','Código cliente':'Customer code','Sin facturas ambos':'Without invoices in either',
  'Territorio':'Territory','Provincia':'Province','Vinculación':'Assignment','Número factura':'Invoice number','Incidencia':'Issue','Diagnóstico incompleto':'Incomplete diagnosis','Explicación':'Explanation','Cartera comercial autorizada':'Authorized sales portfolio',
  'Sin marca registrada':'No registered brand','Sin marca':'No brand','Sin país':'No country','Sin provincia':'No province','Sin cliente identificado':'No identified customer',
  'Visual del mes':'Monthly chart','No hay datos mensuales para las fechas elegidas':'No monthly data for the selected dates','Año actual':'Current year','Ventas mes a mes':'Monthly sales',
  'Enero':'January','Febrero':'February','Marzo':'March','Abril':'April','Mayo':'May','Junio':'June','Julio':'July','Agosto':'August','Septiembre':'September','Octubre':'October','Noviembre':'November','Diciembre':'December',
  'Ene':'Jan','Abr':'Apr','Ago':'Aug','Dic':'Dec',
  'actual':'current','anterior':'previous',
  'Mi cartera':'My portfolio','Mi cartera comercial':'My sales portfolio','Evolución de clientes':'Customer trends','Clientes sin facturación':'Customers without sales','Principales clientes':'Top customers',
  'Clientes que facturan menos':'Customers with lower sales','Clientes que facturan más':'Customers with higher sales','Cambio total de facturación':'Total sales change',
  'Variación de la cartera completa (%)':'Total portfolio change (%)','Clientes sin facturas en el período':'Customers without invoices in the period','De ellos, compraron en el mismo período anterior':'Of these, purchased in the comparable previous period','Facturación anterior de esos clientes':'Previous sales for these customers',
  'Facturación de la cartera':'Portfolio sales','Peso de los 5 clientes principales (%)':'Share of top 5 customers (%)','Clientes con facturas':'Customers with invoices','Cliente sin facturas':'Customer without invoices','Facturación del año anterior':'Previous-year sales','Peso en ventas positivas (%)':'Share of positive sales (%)',
  'Facturación por cliente de tu cartera, incluidos clientes dados de baja, durante el período y el mismo intervalo del año anterior.':'Sales by portfolio customer, including inactive customers, in the period and the same interval last year.',
  'Revisar la actividad de toda la cartera y preparar el seguimiento comercial.':'Review activity across the portfolio and prepare sales follow-up.',
  'Diferencia de facturación por cliente entre períodos equivalentes.':'Difference in sales by customer between comparable periods.',
  'Priorizar las caídas más importantes y detectar clientes en crecimiento.':'Prioritize the largest decreases and identify growing customers.',
  'Clientes de la cartera sin facturación en el período seleccionado, tengan o no facturación en el anterior.':'Portfolio customers without sales in the selected period, whether or not they had sales in the previous one.',
  'Priorizar contactos, especialmente cuando hubo compras el año anterior.':'Prioritize contacts, particularly those who purchased last year.',
  'Ranking de facturación por cliente dentro de la cartera y período seleccionado.':'Sales ranking by customer within the selected portfolio and period.',
  'Identificar clientes relevantes y concentración comercial.':'Identify key customers and sales concentration.',
  'Revisar primero los clientes que sí compraron el año anterior y llevan el período sin facturas.':'Review customers who purchased last year but have no invoices in the current period first.',
  'Hablar primero con los clientes cuya facturación ha caído más, empezando por los mayores importes.':'Contact customers with the largest declines first, starting with the largest amounts.',
  'Cuidar los clientes principales y comprobar si la cartera depende demasiado de unos pocos.':'Look after key customers and check whether the portfolio depends too heavily on a few.',
  'Revisar la actividad de la cartera y contactar con los clientes sin facturas recientes.':'Review portfolio activity and contact customers without recent invoices.',
  'Clientes de tu cartera':'Customers in your portfolio','Clientes del representante principal':'Customers of the main representative','Clientes de representantes del equipo':'Customers of team representatives',
  'Clientes que tienen facturas':'Customers with invoices','Cartera con facturas en período actual':'Portfolio with current invoices','Cartera con facturas en período anterior':'Portfolio with previous invoices','Cartera sin factura en período actual':'Portfolio without current invoices','Cartera sin factura en período anterior':'Portfolio without previous invoices','Cartera sin factura en ambos períodos':'Portfolio without invoices in either period',
  'Clientes sin facturas durante el período':'Customers without invoices in the period','Clientes cuya facturación ha bajado':'Customers with declining sales','Clientes con menos facturación que el año anterior':'Customers with lower sales than last year','Clientes cuya facturación ha subido':'Customers with growing sales','Peso de los cinco principales clientes (%)':'Share of top five customers (%)',
  'Grupos de artículos':'Product groups','Países o provincias con clientes':'Countries or provinces with customers','Países o provincias que han facturado':'Countries or provinces with sales','Número de facturas del período':'Number of invoices in period','Grupos de marca':'Brand groups','Líneas de artículos facturados':'Invoiced product lines','Importe de las líneas de artículos facturados':'Invoiced product line amounts','Variación de artículos facturados (%)':'Invoiced product change (%)','Importe de artículos del año anterior':'Previous-year product amounts',
  'Facturas pendientes de revisar: sin importe':'Invoices to check: missing amounts','Facturas sin importe del período seleccionado':'Invoices without amounts in selected period','Facturas sin importe del año anterior':'Invoices without amounts last year','Estado del informe: cifras parciales':'Report status: partial figures',
  'Más vendidos por país y marca':'Top-selling products by country and brand','Más vendidos por cliente y marca':'Top-selling products by customer and brand','Informe comercial':'Sales report','Cant. anterior':'Previous qty.','Var. cantidad (%)':'Qty. change (%)','Anterior':'Previous','Facturación':'Sales','Fecha / período':'Date / period','Factura':'Invoice',
  'Facturación por marca del cliente':'Customer sales by brand','Facturación por marca y país':'Sales by brand and country','Facturación por cliente del país':'Sales by customer in the country','Facturación por cliente de la provincia':'Sales by customer in the province','Mayor variación de facturación por cliente':'Largest sales changes by customer','Facturación anterior de clientes sin facturas actuales':'Previous sales of customers without current invoices','Principales clientes por facturación':'Top customers by sales',
  'Cantidad neta del período actual. Compara únicamente referencias con la misma unidad de medida.':'Current-period net quantity. Compare only references using the same unit of measure.',
  'Sin numeración':'No number','Revisa qué marcas y artículos destacan. Usa el Excel para consultar el resto de referencias.':'Review the leading brands and products. Use Excel for all remaining references.',
  'Compara los territorios o clientes con más facturación y observa la evolución mensual.':'Compare the territories or customers with the highest sales and review monthly trends.',
  'Contacta primero con los clientes que compraron el año pasado y todavía no han facturado.':'Contact customers who purchased last year but have no current invoices first.',
  'Revisa los clientes que más aportan a la cartera y los que han reducido sus ventas frente al año anterior.':'Review key portfolio customers and those with lower sales than last year.',
  'Revisa los clientes con mayor bajada antes de la próxima reunión comercial.':'Review customers with the largest declines before the next sales meeting.',
  'Revisa los clientes que más aportan a tu cartera y su evolución.':'Review the key customers in your portfolio and their trends.',
  'Cómo leer el informe':'How to read the report','Referencias por marca, cantidades actuales y comparativa anual.':'References by brand, current quantities and year-on-year comparison.','Variación frente al año anterior':'Year-on-year change',
  'Las cantidades corresponden a ventas facturadas autorizadas. Los portes se excluyen. No se suman cantidades de referencias con unidades distintas. El Excel contiene todo el detalle.':'Quantities relate to authorized invoiced sales. Freight is excluded. Quantities with different units are not added together. Excel contains the full detail.',
  'Principales resultados':'Key results','Informe de artículos facturados desde CDI':'Invoiced product report from CDI','Informe generado desde CDI - sin conversión de divisas':'Report generated from CDI - no currency conversion','Qué debes saber':'Key information','Indicadores principales':'Key indicators',
  'No hay cifras disponibles para representar con los filtros elegidos.':'No figures available for the selected filters.','No hay valores distintos de cero para representar con los filtros elegidos.':'No non-zero values for the selected filters.','Sin dato':'No data','No hay evolución mensual disponible para este informe.':'No monthly trend available for this report.','No hay cifras mensuales disponibles para los filtros seleccionados.':'No monthly figures available for the selected filters.','Rojo: valor negativo':'Red: negative value','Sin datos para representar con los filtros seleccionados.':'No data to chart for the selected filters.','Detalle principal':'Main detail',
  'Los importes mostrados anteriormente son PARCIALES: se han sumado las facturas con importe válido y se han dejado pendientes de revisión los documentos siguientes. No se ha convertido un importe nulo en cero.':'The figures above are PARTIAL: invoices with valid amounts have been included and the following documents require review. Missing amounts have not been converted to zero.',
  'No se pudo recuperar el detalle de las facturas afectadas. El número de incidencias procede del resumen agregado de CDI.':'The affected invoice details could not be retrieved. The issue count comes from the CDI aggregate summary.','ADVERTENCIA: el listado de facturas recuperadas es incompleto; revisar también en CDI.':'WARNING: the retrieved invoice list is incomplete; also check CDI.',
  'Para interpretar el informe':'Interpreting the report','Qué conviene mirar primero':'What to review first','Criterios y limitaciones':'Criteria and limitations','Sin nombre':'No name','Sin asignar':'Unassigned','sin numeración':'no number',
});
export const documentLabel = (value, language) => language === 'pt' ? portugueseReportLabel(value) : language === 'en' && typeof value === 'string'
  ? Object.hasOwn(english,value) ? english[value] : clientReportLabel(value,language) : value;
// Region names are generated from ISO codes, not translated from ERP data.
const englishRegions = new Intl.DisplayNames(['en-GB'], {type:'region'});
const portugueseRegions = new Intl.DisplayNames(['pt-PT'], {type:'region'});
export function documentTerritory(row, type, language, fallback) {
  if (language === 'pt') {
    if (type === 'provincias' || type === 'articulos_provincia') {
      if (!row.provincia) return 'Sem província atribuída';
      if (typeof fallback === 'string' && fallback.startsWith('Provincia ')) return `Província ${row.provincia} (sem descrição no catálogo)`;
      return fallback;
    }
    if (!row.pais) return 'Sem país atribuído';
    const code = String(row.pais).trim().toUpperCase();
    const name = /^[A-Z]{2}$/.test(code) ? portugueseRegions.of(code) : null;
    return name && name !== code ? name : `País ${code}`;
  }
  if (language !== 'en') return fallback;
  if (type === 'provincias' || type === 'articulos_provincia') {
    if (!row.provincia) return 'No assigned province';
    if (typeof fallback === 'string' && fallback.startsWith('Provincia ')) return `Province ${row.provincia} (not described in the catalogue)`;
    return fallback; // Preserve official province names.
  }
  if (!row.pais) return 'No assigned country';
  const code = String(row.pais).trim().toUpperCase();
  const name = /^[A-Z]{2}$/.test(code) ? englishRegions.of(code) : null;
  return name && name !== code ? name : `Country ${code}`;
}
export const documentMonth = (value, language) => documentLabel(value, language);
export function renameDocumentSheets(wb, label) {
  const names = wb.SheetNames.map(label);
  if (new Set(names).size !== names.length || names.some(n => n.length > 31 || /[\\/?*\[\]:]/.test(n))) throw new Error('Invalid localized sheet names');
  wb.Sheets = Object.fromEntries(wb.SheetNames.map((name,i)=>[names[i],wb.Sheets[name]]));
  wb.SheetNames = names;
}
export function commercialDocumentChart(report, original) {
  if (report.documentLanguage === 'pt') return commercialDocumentChartPortuguese(report, original);
  if (report.documentLanguage !== 'en') return original;
  const { type, from, to, prevFrom, prevTo, pais, provincia } = report.filters;
  const comparison = `Current period: ${from} to ${to}. Reference period: ${prevFrom} to ${prevTo} (same dates last year).`;
  const selected = report.mode === 'clientes_pais' || report.mode === 'clientes_provincia' || (type === 'paises' ? !!pais : !!provincia);
  const geo = ['paises','provincias'].includes(type);
  const products = type.startsWith('articulos_');
  const area = type === 'paises' ? 'country' : 'Spanish province';
  const monthlyEasy = 'Turquoise: sales in each month of the selected period. Grey or blue: sales in the same month last year.';
  const monthly = `Month-by-month comparison of authorized sales in the same territory and portfolio. ${comparison} Only days in each interval are counted; partial months are not full months. Negative amounts reflect net credit notes. ${report.summary?.totalesParciales ? 'Some invoice amounts are missing; figures are PARTIAL.' : ''}`.trim();
  let mainTitle, easy, main;
  if (type === 'analisis_clientes') {
    const chart = clientReportChartEnglish(report, original);
    return {...original, ...chart, mainTitle:chart.title, comparison};
  }
  if (geo) {
    mainTitle = selected ? `Sales by customer in selected ${area}` : `Total sales by ${area}`;
    easy = selected ? `Each bar shows authorized sales for a customer in the selected ${area}.` : `Each bar shows total authorized sales in a ${area}.`;
    main = `${easy} ${comparison} The main chart shows current-period amounts, not the change between years. Customers without invoices remain in the detail; monthly comparisons appear separately.`;
  } else if (products) {
    mainTitle = 'Top 10 · references by net quantity';
    easy = 'Each bar shows net invoiced quantity for a product reference. Compare only identical units of measure.';
    main = `${easy} ${comparison} Freight and pending orders are excluded; returns retain their signs. The chart shows current-period quantities, not the difference between years.`;
  } else if (type === 'evolucion') {
    mainTitle = 'Largest year-on-year sales changes by customer';
    easy = 'Bars show current sales minus comparable previous sales. Positive means growth; negative means decline.';
    main = `${easy} ${comparison} Ranking is by absolute change, not total sales.`;
  } else if (type === 'sin_facturacion') {
    mainTitle = 'Previous sales of customers without current invoices';
    easy = 'Each bar shows previous sales for a customer without invoices in the selected period.';
    main = `${easy} ${comparison} This is not a debt or proof that a customer has been lost.`;
  } else {
    mainTitle = 'Top customers by sales';
    easy = 'Each bar shows authorized customer sales during the selected period.';
    main = `${easy} ${comparison} The chart does not compare changes between years.`;
  }
  return {...original, mainTitle, easy, main, comparison, monthlyEasy:geo?monthlyEasy:'', monthly:geo?monthly:'', notes:[['Quick explanation',easy],['What is being measured',main]], monthlyNotes:geo?[['Quick explanation',monthlyEasy],['What is compared',monthly]]:[]};
}

function commercialDocumentChartPortuguese(report, original) {
  const { type, from, to, prevFrom, prevTo, pais, provincia } = report.filters;
  const comparison = `Período atual: ${from} a ${to}. Período de referência: ${prevFrom} a ${prevTo} (mesmas datas do ano anterior).`;
  const selected = report.mode === 'clientes_pais' || report.mode === 'clientes_provincia' || (type === 'paises' ? !!pais : !!provincia);
  const geo = ['paises','provincias'].includes(type);
  const products = type.startsWith('articulos_');
  const area = type === 'paises' ? 'país' : 'província espanhola';
  const monthlyEasy = 'Turquesa: faturação de cada mês do período selecionado. Cinzento ou azul: faturação do mesmo mês do ano anterior.';
  const monthly = `Comparação mensal da faturação autorizada no mesmo território e carteira. ${comparison} Contam-se apenas os dias de cada intervalo; os meses parciais não são meses completos. Os valores negativos refletem as notas de crédito líquidas. ${report.summary?.totalesParciales ? 'Existem faturas sem valor; os valores são PARCIAIS.' : ''}`.trim();
  let mainTitle, easy, main;
  if (type === 'analisis_clientes') {
    const chart = clientReportChartPortuguese(report, original);
    return {...original, ...chart, mainTitle:chart.title, comparison};
  }
  if (geo) {
    mainTitle = selected ? `Faturação por cliente ${type === 'paises' ? 'no país selecionado' : 'na província selecionada'}` : `Faturação total por ${area}`;
    easy = selected ? `Cada barra apresenta a faturação autorizada de um cliente ${type === 'paises' ? 'no país selecionado' : 'na província selecionada'}.` : `Cada barra apresenta a faturação total autorizada por ${area}.`;
    main = `${easy} ${comparison} O gráfico principal apresenta os valores do período atual, não a variação entre anos. Os clientes sem faturas constam do detalhe; a comparação mensal é apresentada separadamente.`;
  } else if (products) {
    mainTitle = 'Top 10 · referências por quantidade líquida';
    easy = 'Cada barra apresenta a quantidade líquida faturada de uma referência. Compare apenas unidades de medida iguais.';
    main = `${easy} ${comparison} Excluem-se os portes e as encomendas pendentes; as devoluções mantêm os respetivos sinais. O gráfico apresenta as quantidades do período atual, não a diferença entre anos.`;
  } else if (type === 'evolucion') {
    mainTitle = 'Maiores variações anuais de faturação por cliente';
    easy = 'As barras apresentam a faturação atual menos a faturação anterior comparável. Um valor positivo indica crescimento; um negativo, redução.';
    main = `${easy} ${comparison} A classificação é feita pela variação absoluta, não pela faturação total.`;
  } else if (type === 'sin_facturacion') {
    mainTitle = 'Faturação anterior dos clientes sem faturas atuais';
    easy = 'Cada barra apresenta a faturação anterior de um cliente sem faturas no período selecionado.';
    main = `${easy} ${comparison} Não se trata de uma dívida nem de prova de perda do cliente.`;
  } else {
    mainTitle = 'Principais clientes por faturação';
    easy = 'Cada barra apresenta a faturação autorizada do cliente durante o período selecionado.';
    main = `${easy} ${comparison} O gráfico não compara a variação entre anos.`;
  }
  return {...original, mainTitle, easy, main, comparison, monthlyEasy:geo?monthlyEasy:'', monthly:geo?monthly:'', notes:[['Explicação breve',easy],['O que está a ser medido',main]], monthlyNotes:geo?[['Explicação breve',monthlyEasy],['O que é comparado',monthly]]:[]};
}
