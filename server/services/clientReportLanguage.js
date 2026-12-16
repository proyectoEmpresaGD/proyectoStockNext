import { portugueseReportLabel } from '../../shared/reportPortuguese.js';
/** Localized presentation only. Never pass customer/product names through label(). */
const english = Object.freeze({
  'Resumen':'Summary', 'Clientes':'Customers', 'Guía':'Guide', 'Gráfico':'Chart', 'Facturas sin importe':'Invoices without amounts',
  'Análisis de clientes':'Customer analysis',
  'Ventas por cliente comparadas siempre con las mismas fechas del ejercicio anterior.':'Customer sales compared with the same dates of the previous year.',
  'Ver quién más factura y detectar qué clientes han crecido o han bajado, en una sola tabla.':'Identify the highest-selling customers and those whose sales have increased or decreased, in one table.',
  'Empieza por aquí: significado de las cifras, cómo leer los gráficos y qué comprobar':'Start here: what the figures mean, how to read the charts and what to check',
  'Documentos que debes revisar en CDI. Se excluye su importe desconocido, no la factura. Los totales son parciales.':'Documents to check in CDI. The unknown amount is excluded, not the invoice. Totals are partial.',
  'Lo que debes saber':'Key information', 'Resultado':'Result',
  'Variación de facturación (%)':'Sales change (%)', 'Facturación del período seleccionado':'Sales in the selected period',
  'Facturación en las mismas fechas del año anterior':'Sales in the same dates last year', 'Cambio total respecto al año anterior':'Total change from previous year',
  'Clientes con caída de facturación':'Customers with declining sales', 'Clientes de cartera':'Portfolio customers', 'Clientes del resultado':'Customers in the results',
  'Clientes con facturas actuales':'Customers with current invoices', 'Clientes de cartera sin facturas actuales':'Portfolio customers without current invoices',
  'AVISO: cifras parciales':'WARNING: partial figures', 'Cliente':'Customer', 'Representante de ventas / cartera':'Sales / portfolio representative',
  'Año anterior':'Previous year', 'Actual':'Current period', 'Cambio':'Change', 'Variación (%)':'Change (%)', 'Situación':'Status', 'Origen de cartera':'Portfolio origin',
  'Última factura en períodos':'Last invoice in compared periods', 'Código de cliente':'Customer code', 'País':'Country', 'Representante actual (código)':'Current representative (code)', 'Documentos actuales':'Current documents',
  'Representante':'Representative', 'Serie':'Series', 'Número':'Number', 'Fecha':'Date', 'Período':'Period', 'Motivo':'Reason',
  'Sin documentos en ambos períodos':'No documents in either period', 'Importes incompletos: revisar facturas':'Incomplete amounts: check invoices',
  'Revisar rectificativas':'Check credit notes', 'Sin facturas actuales':'No current invoices', 'Solo facturas actuales':'Current invoices only',
  'Crece':'Increasing', 'Desciende':'Decreasing', 'Documentos con neto cero':'Documents with zero net amount', 'Estable':'Stable',
  'Cliente autorizado':'Authorized customer', 'Sin representante':'No representative', 'Representante asignado':'Assigned representative',
  'Asignación excepcional de facturación':'Exceptional sales assignment', 'Cartera propia':'Own portfolio', 'Subrepresentante':'Assigned team representative',
  'Facturación histórica autorizada':'Authorized historical sales', 'Factura sin importe bruto en CDI':'Invoice without gross amount in CDI',
  'Varios representantes':'Multiple representatives', 'Sin representante asignado':'No assigned representative',
  'Pregunta':'Question', 'Explicación sencilla':'Explanation', '¿Por qué dice PARCIAL?':'Why does it say PARTIAL?',
  '¿Qué facturas debo revisar?':'Which invoices should I check?', '¿Qué sucede con el gráfico?':'What about the chart?',
  'El gráfico solo representa facturación conocida. Los clientes con importes pendientes pueden cambiar de posición cuando se regularicen las facturas.':'The chart shows only known sales amounts. Customers with missing amounts may change position once their invoices are corrected.',
  '¿Para qué sirve?':'What is it for?', 'País seleccionado':'Selected country', 'Todos los países autorizados':'All authorized countries',
  'Actividad seleccionada':'Selected activity', 'Última factura':'Last invoice', 'Última fecha dentro de los dos intervalos comparados, no de todo el histórico.':'Last date within the two compared periods, not across the entire history.',
  'Todos los clientes':'All customers', 'Cartera actual':'Current portfolio', 'Con facturas':'With invoices', 'Sin facturas':'Without invoices',
  'Sin facturas actuales, con anteriores':'No current invoices, with previous invoices', 'En crecimiento':'Growing', 'En descenso':'Declining',
  '¿Qué clientes incluye?':'Which customers are included?', 'Clientes de cartera actual y clientes con facturas de vendedores autorizados en los períodos consultados. Las ventas se atribuyen al representante de la factura; los clientes sin facturación se limitan a la cartera actual.':'Current portfolio customers and customers with invoices from authorized sales representatives in the selected periods. Sales are attributed to the invoice representative; customers without sales are limited to the current portfolio.',
  '¿Qué significa «actual»?':'What does “current” mean?', '¿Qué significa «cambio»?':'What does “change” mean?',
  'Facturación actual menos facturación anterior. Negativo significa que ha bajado. Los abonos pueden reducir la cifra.':'Current sales minus previous sales. A negative value means a decrease. Credit notes may reduce the figure.',
  '¿Cómo se calcula la variación (%)?':'How is the change (%) calculated?',
  'Variación (%) = (actual − año anterior) / año anterior × 100. Sin porcentaje cuando el anterior es cero o negativo, el actual es negativo o hay importes incompletos. Los abonos conservan su signo.':'Change (%) = (current − previous year) / previous year × 100. No percentage is shown if the previous amount is zero or negative, the current amount is negative, or amounts are incomplete. Credit notes retain their sign.',
  '¿Qué debo hacer después?':'What should I do next?', 'Revisa primero los clientes que más facturan y ordena por mayores caídas para detectar a quién conviene contactar.':'Review the highest-selling customers first and sort by largest decreases to identify who to contact.',
  'Importante':'Important', 'Facturación no significa dinero cobrado ni beneficio. La cartera refleja su asignación actual; las ventas se atribuyen al representante de la factura. No se convierten monedas; los datos no deben sumarse entre divisas distintas.':'Sales do not mean cash collected or profit. The portfolio reflects current assignments; sales are attributed to the invoice representative. Currencies are not converted; amounts in different currencies must not be added together.',
  '¿Cómo se aplican los permisos?':'How are permissions applied?', 'Se respetan la cartera, los subrepresentantes y las restricciones de las series H/HH del usuario.':'The user’s portfolio, assigned team representatives and H/HH series restrictions are respected.',
  'Concepto':'Item', 'Cantidad':'Quantity', 'Importe':'Amount', 'Sin etiqueta':'Unlabelled',
  'Comparación visual de los datos del informe, con signos originales del ERP.':'Visual comparison of report data, retaining the original ERP signs.',
  'Sin resultados para los filtros seleccionados.':'No results for the selected filters.', 'Sin cifras disponibles para los filtros seleccionados.':'No figures available for the selected filters.',
  'Sin cantidades netas diferentes de cero en este período':'No non-zero net quantities in this period', 'Sin importes diferentes de cero en este período':'No non-zero amounts in this period',
  'Explicación rápida':'Quick explanation', 'Qué se está contando':'What is being measured',
});
export const normalizeReportLanguage = value => value === 'pt' ? 'pt' : value === 'en' ? 'en' : 'es';

// Only used for generated headings, statuses and help text; never for business identifiers.
export function clientReportLabel(value, language) {
  if (language === 'pt') return portugueseReportLabel(value);
  return language === 'en' && typeof value === 'string' && Object.hasOwn(english, value) ? english[value] : value;
}

export function clientReportRepresentative(row, fallback, language) {
  if (language === 'pt') {
    if (row.variosRepresentantes) return 'Vários representantes';
    if (fallback === 'Sin representante asignado' && !row.representante) return 'Sem representante atribuído';
    if (fallback === `Sin nombre registrado (código ${String(row.representante ?? '').trim()})`) return `Sem nome registado (código ${String(row.representante ?? '').trim()})`;
    return fallback;
  }
  if (language !== 'en') return fallback;
  if (row.variosRepresentantes) return 'Multiple representatives';
  if (fallback === 'Sin representante asignado' && !row.representante) return 'No assigned representative';
  if (fallback === `Sin nombre registrado (código ${String(row.representante ?? '').trim()})`) return `No registered name (code ${String(row.representante ?? '').trim()})`;
  return fallback;
}

export function clientReportChartEnglish(report, chartHelp) {
  const { from, to, prevFrom, prevTo } = report.filters;
  const comparison = `Current period: ${from} to ${to}. Reference period: ${prevFrom} to ${prevTo} (same dates last year).`;
  const mode = chartHelp.clientChartMode;
  let title = 'Customers with the largest increases or decreases compared with last year';
  let easy = 'The bars compare sales for each customer with last year: increases to the right, decreases to the left. The table shows both amounts.';
  let main = `The chart shows the DIFFERENCE between sales from ${from} to ${to} and from ${prevFrom} to ${prevTo} for each customer. Bars to the right show growth and bars to the left show declines. The table also includes the highest-selling customers, even when they are not among the largest changes.`;
  if (mode === 'previous') {
    title = 'Previous sales of customers without current invoices';
    easy = 'Previous-year activity is shown to identify customers to win back.';
    main = `Each bar shows previous-period sales (${prevFrom} to ${prevTo}) for selected customers without current invoices.`;
  } else if (mode === 'sales') {
    title = 'Customers with the highest current sales';
    easy = 'The bars show current sales, not the change between years.';
    main = `Each bar shows authorized customer sales from ${from} to ${to}, in descending order.`;
  } else if (mode === 'loss' || mode === 'growth') {
    const loss = mode === 'loss';
    title = loss ? 'Customers with the largest decreases' : 'Customers with the largest increases';
    easy = loss ? 'The bars show how much customer sales have decreased.' : 'The bars show how much customer sales have increased.';
    main = `The chart shows the difference between current sales and sales in the comparable previous period. ${comparison} Only ${loss ? 'decreases' : 'increases'} among the customers in the results are shown.`;
  }
  return { title, easy, notes: [['Quick explanation', easy], ['What is being measured', main]] };
}

export function clientReportSheetDescription(name, filters, language) {
  if (language === 'pt') {
    if (name === 'Resumen') return `Principais valores da sua carteira de ${filters.from} a ${filters.to}. Consulte o «Guia» para os interpretar.`;
    if (name === 'Clientes') return ({cartera:'Cada linha representa um cliente da carteira autorizada.',evolucion:'Cada linha compara a faturação atual e anterior de um cliente.',sin_facturacion:'Cada linha identifica um cliente sem faturas no período selecionado.',principales:'Cada linha identifica um dos principais clientes por faturação autorizada.'})[filters.type] || 'Cada linha representa um cliente. São apresentados apenas os dados relevantes para a análise de clientes.';
    return null;
  }
  if (language !== 'en') return null;
  if (name === 'Resumen') return `Key figures for your portfolio from ${filters.from} to ${filters.to}. Open “Guide” to understand them.`;
  if (name === 'Clientes') return ({cartera:'Each row represents a customer in the authorized portfolio.',evolucion:'Each row compares a customer’s current and previous sales.',sin_facturacion:'Each row identifies a customer without invoices in the selected period.',principales:'Each row identifies a leading customer by authorized sales.'})[filters.type] || 'Each row represents a customer. Only information relevant to customer analysis is shown.';
  return null;
}

export function clientReportChartPortuguese(report, chartHelp) {
  const { from, to, prevFrom, prevTo } = report.filters;
  const comparison = `Período atual: ${from} a ${to}. Período de referência: ${prevFrom} a ${prevTo} (mesmas datas do ano anterior).`;
  const mode = chartHelp.clientChartMode;
  let title = 'Clientes com maiores aumentos ou reduções face ao ano anterior';
  let easy = 'As barras comparam a faturação de cada cliente com o ano anterior: aumentos à direita e reduções à esquerda. A tabela apresenta ambos os valores.';
  let main = `O gráfico mostra a DIFERENÇA entre a faturação de ${from} a ${to} e a de ${prevFrom} a ${prevTo} para cada cliente. As barras à direita representam crescimento e as da esquerda, redução. A tabela inclui também os clientes com maior faturação, mesmo que não estejam entre as maiores variações.`;
  if (mode === 'previous') {
    title = 'Faturação anterior dos clientes sem faturas atuais';
    easy = 'É apresentada a atividade do ano anterior para identificar clientes a recuperar.';
    main = `Cada barra apresenta a faturação do período anterior (${prevFrom} a ${prevTo}) dos clientes selecionados sem faturas atuais.`;
  } else if (mode === 'sales') {
    title = 'Clientes com maior faturação atual';
    easy = 'As barras apresentam a faturação atual, não a variação entre anos.';
    main = `Cada barra apresenta a faturação autorizada do cliente de ${from} a ${to}, por ordem decrescente.`;
  } else if (mode === 'loss' || mode === 'growth') {
    const loss = mode === 'loss';
    title = loss ? 'Clientes com maiores reduções' : 'Clientes com maiores aumentos';
    easy = loss ? 'As barras indicam quanto diminuiu a faturação de cada cliente.' : 'As barras indicam quanto aumentou a faturação de cada cliente.';
    main = `O gráfico mostra a diferença entre a faturação atual e a do período anterior comparável. ${comparison} São apresentadas apenas as ${loss ? 'reduções' : 'subidas'} dos clientes incluídos nos resultados.`;
  }
  return { title, easy, notes: [['Explicação breve', easy], ['O que está a ser medido', main]] };
}
