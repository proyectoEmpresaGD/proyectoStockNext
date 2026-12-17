import { randomUUID } from 'node:crypto';
import { fairProductUnit } from '../../shared/feriasProductUnits.js';
import { FAIR_CLIENT_GROUPS, FAIR_CLIENT_FIELDS, FAIR_CLIENT_RECOMMENDED, FAIR_CLIENT_FIELD_LABELS, fairClientCompletion } from '../../shared/feriasClientFields.js';

const clean = (value, max = 200) => String(value ?? '').trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fault = (message, status = 400) => Object.assign(new Error(message), { status });
export const fairCurrentYear = () => Number(new Intl.DateTimeFormat('en', {timeZone:'Europe/Madrid',year:'numeric'}).format(new Date()));
export const isFairRequestKey = key => UUID.test(String(key || ''));
export function fairContextLabel(record) {
  return record.origin === 'DIRECTO' ? 'Pedido directo' : [record.fair, record.edition].filter(Boolean).join(' · ');
}
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function normalizeFairSubmission(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fault('Formulario inválido.');
  const requestKey = clean(input.requestKey, 60);
  if (!UUID.test(requestKey)) throw fault('Solicitud sin identificador válido. Recarga el formulario.');
  const type = clean(input.type, 10).toUpperCase();
  if (!['CONTACTO', 'PEDIDO'].includes(type)) throw fault('Selecciona contacto o pedido.');
  const origin = clean(input.origin ?? 'FERIA', 10).toUpperCase();
  if (!['FERIA','DIRECTO'].includes(origin)) throw fault('Selecciona feria o pedido directo.');
  if (origin === 'DIRECTO' && type !== 'PEDIDO') throw fault('Fuera de feria solo se pueden tramitar solicitudes de pedido.');
  const fair = origin === 'DIRECTO' ? '' : clean(input.fair, 120);
  const edition = origin === 'DIRECTO' ? null : Number(input.edition ?? fairCurrentYear());
  if (origin === 'FERIA' && (fair.length < 3 || !Number.isInteger(edition) || edition < 1900 || edition > 2200))
    throw fault('Indica la feria y su edición (año).');
  const kind = clean(input.clientKind, 15).toUpperCase();
  if (!['NUEVO', 'EXISTENTE'].includes(kind)) throw fault('Indica si el cliente es nuevo o existente.');
  // Registrar la visita de un cliente existente sin pedido también es un contacto legítimo.
  const source = input.client && typeof input.client === 'object' && !Array.isArray(input.client) ? input.client : {};
  const client = Object.fromEntries(FAIR_CLIENT_FIELDS.map(([key,,max,type]) => {
    const value = clean(kind === 'EXISTENTE' && !['contact','email','phone','mobile'].includes(key) ? '' : source[key], max);
    if (type === 'email' && value && !EMAIL.test(value)) throw fault(`Revisa el formato de ${FAIR_CLIENT_FIELD_LABELS[key]}.`);
    return [key, type === 'email' ? value.toLowerCase() : value];
  }));
  client.code = kind === 'EXISTENTE' ? clean(input.clientCode, 50) : '';
  client.notes = clean(source.notes, 1500);
  if (kind === 'NUEVO') {
    if (client.company.length < 2 || client.contact.length < 2)
      throw fault('Indica empresa y persona de contacto.');
    if (!client.email && !client.phone && !client.mobile)
      throw fault('Indica al menos un medio de contacto: correo, teléfono o móvil.');
  } else if (!client.code) throw fault('Selecciona un cliente existente del buscador.');
  const thankYou = input.thankYou === true;
  const language = ['es','en','fr','pt'].includes(input.language) ? input.language : 'es';
  if (kind === 'NUEVO' && thankYou && !EMAIL.test(client.email))
    throw fault('Para enviar el agradecimiento hace falta un correo válido. Si no lo tienes, desmarca la opción de agradecimiento.');
  if (kind === 'NUEVO' && input.privacyConfirmed !== true)
    throw fault('Confirma que los datos fueron facilitados para este contacto comercial.');
  const rawLines = Array.isArray(input.lines) ? input.lines : [];
  if (type === 'PEDIDO' && (!rawLines.length || rawLines.length > 25)) throw fault('El pedido debe contener de 1 a 25 artículos.');
  const grouped = new Map();
  for (const row of type === 'PEDIDO' ? rawLines : []) {
    const code = clean(row?.code, 60).toUpperCase();
    const unit = clean(row?.unit, 8).toLowerCase();
    const quantity = Number(row?.quantity);
    if (!code || !['m','ud'].includes(unit) || !Number.isFinite(quantity) || quantity <= 0 || quantity > 100000)
      throw fault('Revisa la referencia, la unidad y la cantidad de todas las líneas.');
    if (unit === 'ud' && !Number.isInteger(quantity)) throw fault('Las unidades se solicitan en números enteros.');
    const agreedPrice = row?.agreedPrice === '' || row?.agreedPrice == null ? null : Number(row.agreedPrice);
    if (agreedPrice !== null && (!Number.isFinite(agreedPrice) || agreedPrice < 0 || agreedPrice > 1000000)) throw fault('Precio acordado inválido.');
    const currency = ['EUR','USD','GBP'].includes(row?.currency) ? row.currency : 'EUR';
    const key = `${code}|${unit}|${agreedPrice}|${currency}`;
    if (grouped.has(key)) grouped.get(key).quantity = Number((grouped.get(key).quantity + quantity).toFixed(3));
    else grouped.set(key, { code, quantity, unit, agreedPrice, currency });
  }
  const lines = [...grouped.values()];
  if (lines.some(line => line.quantity > 100000)) throw fault('La cantidad total del artículo es demasiado alta.');
  return { requestKey, type, origin, fair, edition, privacyConfirmed:input.privacyConfirmed===true, clientKind: kind, client, thankYou, language, lines,
    observations: clean(input.observations, 1500), deliveryAddress: clean(input.deliveryAddress, 1000),
    requestedDelivery: clean(input.requestedDelivery, 80) };
}
export function validateFairProductLines(lines, products) {
  const byCode = new Map(products.map(p => [p.code, p]));
  return lines.map(line => {
    const product = byCode.get(line.code);
    if (!product || product.obsolete === 'S') throw fault(`Referencia no disponible en el catálogo: ${line.code}`);
    validateFairLineUnit(line,product);
    return { ...line, description: product.description, available: null };
  });
}
export function validateFairLineUnit(line, product) {
  const unit = fairProductUnit(product?.productType,product?.description,product?.productFamily);
  if(unit && line.unit!==unit) throw fault(`La referencia ${line.code} se solicita en ${unit==='m'?'metros':'unidades'}. Revisa la cantidad y el precio acordado.`);
  if(unit==='ud'&&!Number.isInteger(line.quantity)) throw fault('Las unidades se solicitan en números enteros.');
}
export function assertAvailability(lines, inventory) {
  const totals = new Map();
  for(const line of lines) totals.set(line.code,(totals.get(line.code)||0)+line.quantity);
  for(const [code,required] of totals) {
    const stock=inventory.find(row=>row.code===code);
    if(!stock || stock.available===null || !Number.isFinite(stock.available))
      throw fault(`No se puede confirmar stock de ${code}. Debe revisarlo Administración.`,409);
    if(required > stock.available + 0.000001)
      throw fault(`Stock insuficiente de ${code}: libre ${stock.available}, solicitado ${required}.`,409);
  }
  const checks = lines.map(line => {
    const data = inventory.find(row => row.code === line.code);
    if (!data || data.available === null || !Number.isFinite(data.available))
      throw fault(`No se puede confirmar stock de ${line.code}. Debe revisarlo Administración.`, 409);
    if (line.quantity > data.available + 0.000001)
      throw fault(`Stock insuficiente de ${line.code}: libre ${data.available}, solicitado ${line.quantity}.`, 409);
    return { ...line, description: data.description, stockTotal: data.stockTotal, reserved: data.reserved,
      pendingServe: data.pendingServe, fairPending: data.fairPending,
      available: data.available, checkedAt: new Date().toISOString(), source: 'PostgreSQL almacén 00 (estimación)' };
  });
  return checks;
}
export const newKey = () => randomUUID();
// Identidad corporativa: imágenes HTTPS del comunicado de CJM Group.
export const FAIR_LOGO_CID = 'cjm-ferias-logo@cjmw.eu'; // compatibilidad con consumidores anteriores
const FAIR_BRAND_FOOTER = `<tr><td align="center" bgcolor="#ffffff" style="padding:18px 12px;border-top:1px solid #dedbd4;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="table-layout:fixed;"><tr><td align="center" valign="middle" width="25%" style="padding:8px 4px;"><a href="https://www.cjmw.eu/#/arenaHome" target="_blank" style="color:#403830;text-decoration:none;"><img src="https://bassari.eu/ImagenesTelasCjmw/ICONOS/01_LOGOTIPOS/LOGOS%20MARCAS/logoArena.png" alt="Arena" width="90" style="display:block;width:90px;max-width:100%;height:auto;margin:0 auto;border:0;"/><span style="display:block;font-size:11px;line-height:18px;">Arena</span></a></td><td align="center" valign="middle" width="25%" style="padding:8px 4px;"><a href="https://www.cjmw.eu/#/bassariHome" target="_blank" style="color:#403830;text-decoration:none;"><img src="https://bassari.eu/ImagenesTelasCjmw/ICONOS/01_LOGOTIPOS/LOGOS%20MARCAS/LOGO%20BASSARI%20negro.png" alt="Bassari" width="90" style="display:block;width:90px;max-width:100%;height:auto;margin:0 auto;border:0;"/><span style="display:block;font-size:11px;line-height:18px;">Bassari</span></a></td><td align="center" valign="middle" width="25%" style="padding:8px 4px;"><a href="https://www.cjmw.eu/#/flamencoHome" target="_blank" style="color:#403830;text-decoration:none;"><img src="https://bassari.eu/ImagenesTelasCjmw/ICONOS/01_LOGOTIPOS/LOGOS%20MARCAS/logoFlamenco.png" alt="Flamenco" width="90" style="display:block;width:90px;max-width:100%;height:auto;margin:0 auto;border:0;"/><span style="display:block;font-size:11px;line-height:18px;">Flamenco</span></a></td><td align="center" valign="middle" width="25%" style="padding:8px 4px;"><a href="https://www.cjmw.eu/#/harbourHome" target="_blank" style="color:#403830;text-decoration:none;"><img src="https://bassari.eu/ImagenesTelasCjmw/ICONOS/01_LOGOTIPOS/LOGOS%20MARCAS/logoHarbour.png" alt="Harbour" width="90" style="display:block;width:90px;max-width:100%;height:auto;margin:0 auto;border:0;"/><span style="display:block;font-size:11px;line-height:18px;">Harbour</span></a></td></tr></table></td></tr>`;
function brandedEmail({title,subtitle,body,internal=false,language='es'}) {
  const h=escapeHtml;
  const lang=internal || !['es','en','fr','pt'].includes(language) ? 'es' : language;
  const footer={es:'Gracias por tu interés en nuestras colecciones.',en:'Thank you for your interest in our collections.',fr:'Merci de l’intérêt que vous portez à nos collections.',pt:'Agradecemos o seu interesse nas nossas coleções.'};
  return `<!doctype html><html lang="${lang==='pt'?'pt-PT':lang}"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${h(title)}</title></head><body style="margin:0;padding:0;background:#f3f1ed;font-family:Arial,Helvetica,sans-serif;color:#292925;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f3f1ed;"><tr><td align="center" style="padding:20px 10px;">
  <!--[if mso]><table role="presentation" width="620" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:620px;background:#ffffff;border:1px solid #dedbd4;">
  <tr><td align="center" style="padding:26px 20px 22px;border-top:4px solid #302e29;border-bottom:1px solid #dedbd4;">
  <a href="https://www.cjmw.eu/" target="_blank" style="display:inline-block;"><img src="https://bassari.eu/ImagenesTelasCjmw/ICONOS/01_LOGOTIPOS/LOGOS%20MARCAS/logoCJM_group.png" alt="CJM Group" width="145" style="width:145px;max-width:100%;height:auto;display:block;margin:0 auto;border:0;"/></a>
  <p style="font-size:11px;letter-spacing:2px;color:#625b50;margin:12px 0 0;">${internal?'CJM GROUP · STOCK+':lang==='pt'?'CJM GROUP · COLEÇÕES TÊXTEIS':'CJM GROUP · TEXTILE COLLECTIONS'}</p>
  </td></tr><tr><td style="padding:26px 20px 30px;">
  <p style="font-size:11px;font-weight:bold;letter-spacing:1.6px;color:#685d4c;text-transform:uppercase;margin:0 0 10px;">${h(subtitle)}</p>
  <h1 style="font-family:Georgia,'Times New Roman',serif;font-size:${internal?'27':'32'}px;line-height:1.23;margin:0 0 24px;font-weight:normal;color:#292925;overflow-wrap:anywhere;word-break:break-word;">${h(title)}</h1>
  ${body}
  </td></tr>${FAIR_BRAND_FOOTER}<tr><td align="center" style="padding:24px 20px;background:#f6f4f0;border-top:1px solid #dedbd4;font-size:12px;color:#625b50;line-height:1.7;">
  <strong style="color:#292925;letter-spacing:1px;">CJM GROUP</strong><br/>
  ${internal?'Comunicación interna para gestión comercial y administrativa.':footer[lang]}<br/>
  <a href="mailto:info@cjmw.eu" style="color:#4b453c;text-decoration:underline;">info@cjmw.eu</a> &nbsp;·&nbsp; <a href="https://www.cjmw.eu/" style="color:#4b453c;text-decoration:underline;">www.cjmw.eu</a>
  </td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
}
function displayPair(k,v){return `<tr><th scope="row" width="40%" align="left" valign="top" style="padding:10px 10px 10px 0;border-bottom:1px solid #e8e4de;font-size:12px;line-height:1.5;color:#625b50;overflow-wrap:anywhere;word-break:break-word;">${escapeHtml(k)}</th><td valign="top" style="padding:10px 0;border-bottom:1px solid #e8e4de;font-size:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;">${escapeHtml(v)}</td></tr>`;}
function sectionTitle(value){return `<h2 style="font-size:15px;line-height:1.4;color:#292925;margin:26px 0 8px;padding-bottom:8px;border-bottom:2px solid #aaa08e;">${escapeHtml(value)}</h2>`;}
export function mailHtml(record, internal = true) {
  const c = record.client || {};
  const h = escapeHtml;
  if (!internal) {
    const copy = {
      es: ['Gracias por visitarnos','Estimado/a','Ha sido un placer recibir tu visita y compartir contigo nuestras colecciones de tejidos. Gracias por tu interés en CJM Group.','Nuestro equipo está a tu disposición para ampliar cualquier información sobre nuestras colecciones. Esperamos volver a verte pronto.','Un cordial saludo,','Equipo CJM Group','Descubrir nuestras colecciones','Hola'],
      en: ['Thank you for visiting us','Dear','It was a pleasure welcoming you and sharing our fabric collections with you. Thank you for your interest in CJM Group.','Our team remains at your disposal for any further information about our collections. We look forward to seeing you again.','Kind regards,','The CJM Group Team','Explore our collections','Hello'],
      pt: ['Agradecemos a sua visita','Olá','Foi um prazer receber a sua visita e apresentar-lhe as nossas coleções de tecidos. Agradecemos o seu interesse pelo CJM Group.','A nossa equipa está à sua disposição para qualquer informação adicional sobre as nossas coleções. Esperamos contar novamente com a sua visita.','Com os melhores cumprimentos,','Equipa CJM Group','Descobrir as nossas coleções','Olá'],
      fr: ['Merci de votre visite','Bonjour','Nous avons eu le plaisir de vous accueillir et de vous présenter nos collections de tissus. Merci de l’intérêt que vous portez à CJM Group.','Notre équipe reste à votre disposition pour tout renseignement complémentaire sur nos collections. Au plaisir de vous revoir prochainement.','Bien cordialement,','L’équipe CJM Group','Découvrir nos collections','Bonjour'],
    };
    const directCopy = {
      es: ['Gracias por tu solicitud','Hemos recibido tu solicitud de pedido. Nuestro equipo revisará su disponibilidad y condiciones antes de tramitarla.','Nos pondremos en contacto contigo para continuar la gestión.'],
      en: ['Thank you for your request','We have received your order request. Our team will check availability and terms before processing it.','We will contact you to continue processing your request.'],
      fr: ['Merci pour votre demande','Nous avons reçu votre demande de commande. Notre équipe vérifiera la disponibilité et les conditions avant de la traiter.','Nous vous contacterons pour poursuivre le traitement.'],
      pt: ['Obrigado pelo seu pedido','Recebemos o seu pedido de encomenda. A nossa equipa verificará a disponibilidade e as condições antes de o processar.','Entraremos em contacto consigo para dar seguimento ao pedido.'],
    };
    const [visitTitle,greeting,visitP1,visitP2,closing,signature,cta,fallback] = copy[record.language] || copy.es;
    const [title,p1,p2] = record.origin === 'DIRECTO' ? directCopy[record.language] || directCopy.es : [visitTitle,visitP1,visitP2];
    const body=`<p style="font-size:16px;line-height:1.7;margin:0 0 18px;">${h(c.contact ? `${greeting} ${c.contact}` : fallback)},</p>
      <p style="font-size:16px;line-height:1.7;margin:0 0 16px;">${h(p1)}</p>
      <p style="font-size:16px;line-height:1.7;margin:0 0 24px;">${h(p2)}</p>
      <p style="font-size:16px;line-height:1.7;margin:0 0 26px;">${h(closing)}<br/><strong>${h(signature)}</strong></p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#302e29" style="padding:14px 20px;"><a href="https://www.cjmw.eu/" style="display:inline-block;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:underline;">${h(cta)}</a></td></tr></table>`;
    return brandedEmail({title,subtitle:record.origin==='DIRECTO'?'CJM Group':fairContextLabel(record),body,language:record.language});
  }
  const fields = [[record.origin==='DIRECTO'?'Origen':'Feria',fairContextLabel(record)],['Tipo',record.type],['Registrado por',record.salesperson],['Usuario de Stock+',record.registrarUsername],
    ['Representante responsable',record.representativeName ? `${record.representativeName} (${record.representativeCode || 'sin código'})` : record.representativeCode ? `Código ${record.representativeCode}` : 'Pendiente de asignar'],['Código cliente',c.code]];
  const groups = FAIR_CLIENT_GROUPS.map(group => {
    const rows=group.fields.filter(([key])=>c[key]).map(([key,label])=>displayPair(label,c[key])).join('');
    return rows ? `${sectionTitle(group.title)}<table width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;">${rows}</table>` : '';
  }).join('');
  const completion = fairClientCompletion(c);
  const outstanding = completion.missing.length ? `<p style="font-size:13px;line-height:1.6;color:#805016;"><strong>Datos recomendados por completar:</strong> ${completion.missing.map(h).join(', ')}.</p>` : '';
  const renderFields = pairs => `<table width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;">${pairs.filter(([,v])=>v).map(([k,v])=>displayPair(k,v)).join('')}</table>`;
  const notes=[['Notas del cliente',c.notes],['Entrega solicitada',record.requestedDelivery],['Dirección de entrega',record.deliveryAddress],['Observaciones del pedido',record.observations]];
  const table = record.lines?.length ? `${sectionTitle(`Artículos solicitados · ${record.lines.length} líneas`)}<table cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;table-layout:fixed;font-size:13px;line-height:1.5;">
    <thead><tr style="background:#302e29;color:#ffffff;text-align:left;"><th scope="col" width="52%" style="padding:10px 8px;">Referencia / artículo</th><th scope="col" width="22%" style="padding:10px 6px;">Cantidad</th><th scope="col" width="26%" style="padding:10px 6px;">Precio</th></tr></thead><tbody>
    ${record.lines.map((line,i)=>`<tr style="background:${i%2?'#f6f4f0':'#ffffff'};"><td valign="top" style="padding:12px 8px;border-bottom:1px solid #dedbd4;overflow-wrap:anywhere;word-break:break-word;"><strong>${h(line.code)}</strong><br/>${h(line.description)}</td><td valign="top" style="padding:12px 6px;border-bottom:1px solid #dedbd4;overflow-wrap:anywhere;word-break:break-word;"><strong>${h(line.quantity)} ${h(line.unit)}</strong></td><td valign="top" style="padding:12px 6px;border-bottom:1px solid #dedbd4;overflow-wrap:anywhere;word-break:break-word;">${line.agreedPrice==null?'Sin precio pactado':`${h(line.agreedPrice)} ${h(line.currency)}`}</td></tr>`).join('')}
    </tbody></table><p style="font-size:12px;color:#625b50;line-height:1.6;">Solicitud comercial sin comprobación obligatoria de stock. Administración confirmará disponibilidad y condiciones antes de tramitarla.</p>` : '';
  const body=`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="#f6f4f0" style="padding:16px;border-left:3px solid #93836a;overflow-wrap:anywhere;word-break:break-word;"><p style="font-size:11px;letter-spacing:1px;color:#625b50;margin:0 0 6px;">CLIENTE</p><p style="font-family:Georgia,'Times New Roman',serif;font-size:23px;margin:0 0 6px;">${h(c.company || 'Cliente sin razón social indicada')}</p><p style="font-size:13px;line-height:1.6;margin:0;">${[c.code,c.contact,c.city,c.country].filter(Boolean).map(h).join(' · ')}</p></td></tr></table>
  <p style="font-size:13px;line-height:1.6;color:#754a16;margin:16px 0;"><strong>${record.type==='PEDIDO'?'Solicitud pendiente de tramitación':'Visita comercial registrada'}.</strong> Este formulario no genera ni reserva pedidos automáticamente.</p>
  ${table}${notes.some(([,v])=>v)?sectionTitle('Entrega y observaciones')+renderFields(notes):''}
  ${groups}${sectionTitle('Seguimiento interno')}${renderFields(fields)}
  <p style="font-size:12px;line-height:1.6;color:#625b50;overflow-wrap:anywhere;word-break:break-all;"><strong>Referencia interna:</strong> ${h(record.id)}</p>
  <p style="font-size:13px;line-height:1.6;color:#625b50;">Datos recomendados recibidos: <strong>${completion.complete} de ${completion.total}</strong>. Los campos omitidos no han sido inventados.</p>${outstanding}`;
  return brandedEmail({title:record.type === 'PEDIDO'?'Solicitud de pedido':'Registro de contacto',subtitle:`${fairContextLabel(record)} · Comunicación interna`,body,internal:true});
}

// Disponibilidad conservadora para solicitudes recibidas en feria.
// stockactual ya descuenta reservas de lotes; las reservas sin lote se
// restan adicionalmente. No sumar filas de distintas empresas/ejercicios.
export function summarizeFairInventory(codes, stockRows, noLotReservations, fairRequests, products) {
  const noLot = new Map(noLotReservations.map(r=>[r.code,Number(r.amount||0)]));
  const fair = new Map(fairRequests.map(r=>[r.code,Number(r.amount||0)]));
  const masters = new Map(products.map(p=>[p.code,p]));
  return codes.map(code=>{
    const matches=stockRows.filter(row=>String(row.codprodu??'').trim().toUpperCase()===code);
    const product=masters.get(code);
    const pendingFair=fair.get(code)||0;
    if(matches.length!==1 || !product || product.obsolete==='S') return {
      code,description:product?.description||'',available:null,stockTotal:null,reserved:null,pendingServe:null,fairPending:pendingFair,
    };
    const stock=matches[0];
    const reserved=Math.max(0,Number(stock.stockreservado||0))+(noLot.get(code)||0);
    const pendingServe=Math.max(0,Number(stock.canpenservir||0));
    const numeric = value => value == null || String(value).trim()==='' ? null : Number(value);
    const free=numeric(stock.stockactual);
    const total=numeric(stock.stocktotal);
    return { code,description:product.description,stockTotal:Number.isFinite(total)?total:null,
      reserved,pendingServe,fairPending:pendingFair,
      available:Number.isFinite(free)?Math.max(0,Number((free-(noLot.get(code)||0)-pendingServe-pendingFair).toFixed(3))):null,
    };
  });
}
