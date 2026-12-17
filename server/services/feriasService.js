import { withTransaction } from '../db/withTransaction.js';
import { randomUUID, createHash } from 'node:crypto';
import nodemailer from 'nodemailer';
import { ClienteModel } from '../models/Postgres/clients.js';
import { ProductModel } from '../models/Postgres/productos.js';
import { StockModel } from '../models/Postgres/stock.js';
import { normalizeUserClientAccess } from '../utils/clientPortfolioAccess.js';
import { normalizeFairSubmission, validateFairProductLines, validateFairLineUnit, mailHtml, summarizeFairInventory, escapeHtml, fairContextLabel, isFairRequestKey } from './feriasRules.js';
import { createFeriasMailPolicy, FERIAS_TEST_MAILBOX, isFeriasTestMessage, prepareFeriasMailSubject } from './feriasMailRouting.js';
import { getFairRepresentative, requireFairNewClientRepresentative, getFairVisitorScope, isFairAdmin, isFairReportAdmin, fairVisitorIdentitySQL } from './feriasVisitorRegistry.js';
import { buildFairRepresentativeReport, createFairRepresentativeWorkbook } from './feriasReport.js';
import { sanitizeFairDraft } from '../../shared/feriasDraft.js';
import { fairProductUnit, reconcileFairDraftUnits } from '../../shared/feriasProductUnits.js';
import { fairDeliveryAddressKey, makeFairPrincipalAddress, mergeFairDeliveryAddresses } from '../../shared/feriasDeliveryAddresses.js';

const error = (message, status = 400) => Object.assign(new Error(message), { status });
const text = v => String(v ?? '').trim();
const normalizeUser = user => String(user?.id ?? user?.username ?? '');
const commercial = user => [user?.nombre,user?.apellido1,user?.apellido2].map(text).filter(Boolean).join(' ') || text(user?.username) || 'Comercial';
export function createFairService({ pool, mailer, stockReader = opts => StockModel.getAll(opts), clientModel = ClienteModel, productModel = ProductModel, env = process.env } = {}) {
  // Credenciales propias opcionales: no es necesario cambiar el correo de los demás módulos.
  const ownMailAccount = Boolean(text(env.FERIAS_EMAIL_USER) || text(env.FERIAS_EMAIL_PASS));
  const smtpUser = ownMailAccount ? text(env.FERIAS_EMAIL_USER) : text(env.EMAIL_USER);
  const smtpPass = ownMailAccount ? text(env.FERIAS_EMAIL_PASS) : text(env.EMAIL_PASS);
  const outgoing = mailer || nodemailer.createTransport({
    host: env.EMAIL_HOST || 'send.one.com', port: Number(env.EMAIL_PORT || 465),
    secure: true, auth: { user: smtpUser, pass: smtpPass }, connectionTimeout:15000,greetingTimeout:15000,socketTimeout:60000,
  });
  const notificationAddress = text(env.FERIAS_PEDIDOS_EMAIL) || 'pedidos@cjmgroup.es';
  const mailPolicy = createFeriasMailPolicy(env);
  // Remitente corporativo fijo para los dos correos del módulo Ferias.
  // La cuenta SMTP autenticada debe ser info@cjmw.eu o tener permiso 'send as'.
  const senderAddress = 'CJM Worldwide <info@cjmw.eu>';
  const replyAddress = 'info@cjmw.eu';
  const mailReady = Boolean(smtpUser && smtpPass);
  // Extrae los datos disponibles de la ficha existente; no se permite que
  // el navegador modifique los datos maestros: solo contacto de esta visita.
  function existingClientData(found) {
    const emails = text(found.email).split(/[,;\s]+/).filter(v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
    return {
      code: text(found.codclien), company: text(found.razclien), tradingName: text(found.nomcomer),
      contact: text(found.nomclien), email: emails[0] || '', alternateEmail: emails[1] || '', phone: text(found.tlfno),
      taxId: text(found.nif), address: text(found.direccion), postalCode: text(found.cp),
      city: text(found.localidad), province: text(found.codprovi), country: text(found.codpais),
      taxPersonType: text(found.codtippersona), taxRegime: text(found.codiva),
      tariffPreference: text(found.codtarifa), paymentTerms: text(found.codforpago),
      shippingTerms: text(found.portes), shippingMethod: text(found.forenvio),
      representativeCode: text(found.codrepre),
      notes: '',
    };
  }
  async function selectClient(code, user, db = pool) {
    const access = normalizeUserClientAccess(user);
    if (!await clientModel.userCanAccessClient({ targetCodclien: code, ...access, client: db })) throw error('Este cliente no está en tu cartera autorizada.', 403);
    const found = await clientModel.getById({ codclien: code, client: db });
    if (!found || text(found.dadobaja).toUpperCase() === 'S') throw error('El cliente no está activo.', 400);
    return existingClientData(found);
  }
  async function lookupClients(query, user) {
    const q = text(query).slice(0,100);
    if (q.length < 2) return [];
    const access = normalizeUserClientAccess(user);
    const data = await clientModel.searchForFair({ limit: 12, query: q, ...access });
    return data.map(existingClientData);
  }
  async function getDeliveryAddresses(code,user){
    const clientCode=text(code);
    if(!clientCode||clientCode.length>50)throw error('Cliente no válido.');
    // Mismo control de acceso que el envío de solicitudes; nunca consultar otra cartera.
    const client=await selectClient(clientCode,user);
    const {rows}=await pool.query(`
      WITH candidates AS (
        SELECT razentre AS recipient,direccion AS address,cp AS "postalCode",localidad AS city,
          codprovi AS province,codpais AS country,fecha,ejercicio,codseralbventa,nalbventa,
          ROW_NUMBER() OVER (
            PARTITION BY upper(btrim(regexp_replace(btrim(coalesce(direccion,'')), '[[:space:],.]+', ' ', 'g'))),
              upper(btrim(coalesce(cp,''))),upper(btrim(coalesce(localidad,''))),upper(btrim(coalesce(codpais,'')))
            ORDER BY fecha DESC NULLS LAST,ejercicio DESC,codseralbventa DESC,nalbventa DESC
          ) AS position
        FROM albventa
        WHERE btrim(codclien)=$1 AND nullif(btrim(direccion),'') IS NOT NULL
      )
      SELECT recipient,address,"postalCode",city,province,country,fecha::date::text AS "lastUsed"
      FROM candidates WHERE position=1
      ORDER BY fecha DESC NULLS LAST,ejercicio DESC,codseralbventa DESC,nalbventa DESC
    `,[clientCode]);
    const history=rows.map(row=>{
      const address={recipient:text(row.recipient),address:text(row.address),postalCode:text(row.postalCode),city:text(row.city),
        province:text(row.province),country:text(row.country),lastUsed:text(row.lastUsed),source:'history'};
      return {...address,id:'history:'+createHash('sha256').update(fairDeliveryAddressKey(address)).digest('hex').slice(0,24)};
    });
    return mergeFairDeliveryAddresses(makeFairPrincipalAddress(client),history);
  }
  async function searchProducts(query) {
    const q = text(query).slice(0,80);
    if (q.length < 2) return [];
    // Misma búsqueda por palabras y referencias que /api/products/search
    // (Stock), manteniendo además colección/marca y artículos de muestras.
    const rows = await productModel.search({query:q,limit:200,includeCatalogFields:true,activeOnly:true});
    const products = new Map();
    for (const p of rows) {
      const code=text(p.codprodu);
      if (!code || text(p.obsoleto).toUpperCase()==='S' || products.has(code.toUpperCase())) continue;
      const productType=text(p.codtipo),productFamily=text(p.codfamil),description=text(p.desprodu);
      products.set(code.toUpperCase(),{code,description,collection:text(p.coleccion),brand:text(p.codmarca),image:p.imageBuena||null,productType,productFamily,unit:fairProductUnit(productType,description,productFamily)});
    }
    return [...products.values()].slice(0,100);
  }
  async function inventory(lines, db = pool) {
    const codes = [...new Set(lines.map(l => l.code))];
    if (!codes.length) return [];
    const queries = [
      () => stockReader({ codes, client: db, includePurchaseInfo: false, preserveUnknown: true }),
      () => db.query(`SELECT UPPER(TRIM(pr.codprodu::text)) AS code, COALESCE(SUM(pr.stockreservado),0)::numeric AS amount
        FROM productoreservados pr JOIN reservas r ON r.idreserva=pr.idreserva
        WHERE r.fechavencimientoreserva >= (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Madrid')::date
          AND (pr.lotereservado IS NULL OR TRIM(pr.lotereservado::text)='')
          AND UPPER(TRIM(pr.codprodu::text))=ANY($1::text[])
        GROUP BY UPPER(TRIM(pr.codprodu::text))`, [codes]),
      () => db.query(`SELECT UPPER(TRIM(codprodu::text)) AS code, COALESCE(desprodu,'') AS description,
        COALESCE(UPPER(TRIM(obsoleto::text)),'') AS obsolete, TRIM(COALESCE(codtipo::text,'')) AS "productType", TRIM(COALESCE(codfamil::text,'')) AS "productFamily"
        FROM productos WHERE UPPER(TRIM(codprodu::text))=ANY($1::text[])`, [codes]),
    ];
    const results = [];
    if (db === pool) results.push(...await Promise.all(queries.map(run => run())));
    else for (const run of queries) results.push(await run());
    const [rows, reservations, products] = results;
    const productsByCode=new Map(products.rows.map(p=>[p.code,p]));
    for (const line of lines) validateFairLineUnit(line,productsByCode.get(line.code));
    return summarizeFairInventory(codes,rows,reservations.rows,[],products.rows);

  }
  async function checkAvailability(input) {
    const codes = Array.isArray(input) ? input : [];
    if (codes.length > 25 || codes.some(l => !l || !text(l.code) || text(l.code).length>60 || !Number.isFinite(Number(l.quantity)) || Number(l.quantity)<=0 || Number(l.quantity)>100000 || !['m','ud'].includes(l.unit) || (l.unit==='ud'&&!Number.isInteger(Number(l.quantity))))) throw error('Revisa los artículos a consultar.');
    const normalized = codes.map(l => ({code:text(l.code).toUpperCase(),quantity:Number(l.quantity),unit: text(l.unit) }));
    const values = await inventory(normalized);
    const totals = new Map();
    for(const line of normalized) totals.set(line.code,(totals.get(line.code)||0)+line.quantity);
    return { items: values, checkedAt: new Date().toISOString(), source: 'PostgreSQL: almacén 00, no reserva mercancía',
      canSubmit: [...totals].every(([code,qty]) => {
        const row=values.find(item=>item.code===code);
        return row && row.available!==null && Number.isFinite(row.available) && row.available>=qty;
      }) };
  }
  async function storeSubmission(input, user) {
    const data = normalizeFairSubmission(input);
    const payloadHash=createHash('sha256').update(JSON.stringify(data)).digest('hex');
    const userId = normalizeUser(user);
    if (!userId) throw error('La sesión no identifica al comercial.', 401);
    return withTransaction(pool, async db => {
      // Lock idempotency even before the row exists to serialize same key submissions.
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [data.requestKey]);
      const existing = await db.query('SELECT id, estado, usuario_id,payload_hash FROM ferias_solicitudes WHERE request_key=$1', [data.requestKey]);
      if (existing.rows.length) {
        if (existing.rows[0].usuario_id !== userId) throw error('Solicitud existente de otro usuario.', 403);
        if(existing.rows[0].payload_hash&&existing.rows[0].payload_hash!==payloadHash)
          throw Object.assign(error('Esta referencia ya corresponde a una solicitud guardada. Comprueba su contenido antes de crear otra.',409),{code:'FERIAS_REQUEST_CHANGED'});
        await db.query('DELETE FROM ferias_borradores WHERE usuario_id=$1 AND request_key=$2',[userId,data.requestKey]);
        return { id: existing.rows[0].id, status: existing.rows[0].estado, existing: true };
      }
      // Serializa el recuento por usuario incluso con claves de petición diferentes.
      await db.query('SELECT pg_advisory_xact_lock(62103, hashtext($1))', [userId]);
      // Limita envíos repetitivos aunque el usuario cambie la clave de petición.
      const counts=await db.query(`SELECT COUNT(*) FILTER (WHERE created_at > now()-interval '1 minute')::int AS recent,
        COUNT(*) FILTER (WHERE created_at > now()-interval '1 day')::int AS daily
        FROM ferias_solicitudes WHERE usuario_id=$1`,[userId]);
      if(Number(counts.rows[0]?.recent)>4 || Number(counts.rows[0]?.daily)>=60)
        throw error('Demasiadas solicitudes de feria. Contacta con Administración antes de continuar.',429);
      let client = data.client;
      if (data.clientKind === 'EXISTENTE') {
        client = await selectClient(data.client.code, user, db);
        for (const key of ['contact','email','phone','mobile']) {
          if (Object.hasOwn(input.client || {}, key)) client[key] = data.client[key];
        }
      }
      if (data.thankYou && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client.email)) throw error('Indica un correo válido para el agradecimiento o desactívalo.');
      // El representante lo fija el servidor desde la sesión o la ficha ERP.
      const assigned = getFairRepresentative(user, client, data.clientKind);
      // Impide contactos y pedidos de clientes nuevos sin representante; no afecta a clientes existentes.
      // El código procede del usuario autenticado por el servidor y no puede aportarlo React.
      requireFairNewClientRepresentative(data.clientKind, assigned);
      let representativeName = assigned.name;
      if (assigned.code && !representativeName) {
        const representative = await db.query(`SELECT nombre,apellido1,apellido2,username
          FROM usuarios WHERE BTRIM(codrepre::text)=$1 ORDER BY id LIMIT 1`, [assigned.code]);
        const rep = representative.rows[0];
        if (rep) representativeName = [rep.nombre,rep.apellido1,rep.apellido2].map(text).filter(Boolean).join(' ') || text(rep.username);
      }
      let lines = [];
      if (data.type === 'PEDIDO') {
        const codes = [...new Set(data.lines.map(l => l.code))];
        const { rows } = await db.query(`SELECT UPPER(TRIM(codprodu::text)) AS code, COALESCE(desprodu,'') AS description,
          COALESCE(UPPER(TRIM(obsoleto::text)),'') AS obsolete, TRIM(COALESCE(codtipo::text,'')) AS "productType", TRIM(COALESCE(codfamil::text,'')) AS "productFamily" FROM productos
          WHERE UPPER(TRIM(codprodu::text))=ANY($1::text[])`, [codes]);
        lines = validateFairProductLines(data.lines, rows);
      }
      const id = randomUUID();
      await db.query(`INSERT INTO ferias_solicitudes
       (id,request_key,tipo,feria,usuario_id,comercial,registrador_username,representante_codigo,representante_nombre,cliente_tipo,cliente_codigo,cliente,lineas,observaciones,entrega_solicitada,direccion_entrega,enviar_agradecimiento,idioma_correo,origen,feria_edicion,modo_prueba,privacidad_confirmada,payload_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
       [id,data.requestKey,data.type,data.fair,userId,commercial(user),text(user?.username)||null,assigned.code,representativeName,data.clientKind,client.code||null,JSON.stringify(client),JSON.stringify(lines),data.observations,data.requestedDelivery,data.deliveryAddress,data.thankYou,data.language,data.origin,data.edition,mailPolicy.testMode,data.privacyConfirmed,payloadHash]);
      for (const [purpose,intendedTo] of [['INTERNO',notificationAddress],...(data.thankYou ? [['CLIENTE',client.email]] : [])]) {
        const stable = createHash('sha256').update(`${id}:${purpose}`).digest('hex').slice(0,32);
        // El destino de la cola se fija al registrar: apagar el modo prueba
        // NO cambia retrospectivamente el destinatario de correos pendientes.
        const to = mailPolicy.destination(intendedTo);
        const testMarker = mailPolicy.testMode ? 'test-' : '';
        await db.query(`INSERT INTO ferias_correos (id,solicitud_id,destino_tipo,destinatario,message_id)
         VALUES ($1,$2,$3,$4,$5)`,[randomUUID(),id,purpose,to,`<feria-${testMarker}${stable}@cjmgroup.es>`]);
      }
      await db.query('DELETE FROM ferias_borradores WHERE usuario_id=$1 AND request_key=$2',[userId,data.requestKey]);
      return { id, status:'PENDIENTE_EMAIL', existing:false };
    });
  }
  async function dispatch(id, user) {
    // Send after commit: no email exists for a failed database transaction.
    if (!mailReady) return;
    const { rows } = await pool.query('SELECT * FROM ferias_solicitudes WHERE id=$1', [id]);
    const record = rows[0];
    if (!record) return;
    if (record.usuario_id !== normalizeUser(user) && !isFairAdmin(user)) throw error('Solicitud no encontrada.',404);
    if(record.estado==='REGISTRADA_ERP') return;
    const mailRecord = { id:record.id, fair:record.feria, edition:record.feria_edicion, origin:record.origen, type:record.tipo,
      salesperson:record.comercial, registrarUsername:record.registrador_username,
      representativeCode:record.representante_codigo, representativeName:record.representante_nombre,
      client:record.cliente, lines:record.lineas,
      observations:record.observaciones, requestedDelivery:record.entrega_solicitada, deliveryAddress:record.direccion_entrega, language:record.idioma_correo };
    for (const purpose of ['INTERNO','CLIENTE']) {
      const { rows: pending } = await withTransaction(pool,async db=>{
        const {rows: current}=await db.query('SELECT estado,modo_prueba FROM ferias_solicitudes WHERE id=$1 FOR UPDATE',[id]);
        if(!current.length||current[0].estado==='REGISTRADA_ERP')return {rows:[]};
        const testMode=mailPolicy.testMode||current[0].modo_prueba===true;
        const claimed=await db.query(`UPDATE ferias_correos
         SET estado='ENVIANDO', inicio_envio_at=now(), destinatario=CASE WHEN $3::boolean THEN $4::text ELSE destinatario END,
           message_id=CASE WHEN $3::boolean AND message_id NOT LIKE '<feria-test-%' THEN REPLACE(message_id,'<feria-','<feria-test-') ELSE message_id END
         WHERE solicitud_id=$1 AND destino_tipo=$2 AND estado='PENDIENTE'
         RETURNING *`, [id,purpose,testMode,FERIAS_TEST_MAILBOX]);
        if(testMode&&claimed.rows.length)await db.query("UPDATE ferias_solicitudes SET modo_prueba=TRUE WHERE id=$1",[id]);
        return claimed;
      });
      if (!pending.length) continue;
      const notification = pending[0];
      // Si se cambia el .env entre crear y enviar, se respeta igualmente
      // el buzón de prueba fijado al crear el mensaje. La ruta PENDIENTE de
      // versiones anteriores también se redirige cuando la prueba está activa.
      const testDelivery = mailPolicy.testMode || isFeriasTestMessage(notification.message_id);
      const intendedRecipient = purpose === 'INTERNO' ? notificationAddress : text(record.cliente?.email);
      const directSubjects={es:'Gracias por tu solicitud',en:'Thank you for your order request',fr:'Merci pour votre demande',pt:'Obrigado pelo seu pedido'};
      const originalSubject = purpose==='INTERNO'
        ? `[${record.origen==='DIRECTO'?'Pedido directo':'Feria '+fairContextLabel(mailRecord)}] ${record.tipo==='PEDIDO'?'Pedido solicitado':'Nuevo contacto'} · ${record.cliente.company}`
        : record.origen==='DIRECTO'?`${directSubjects[record.idioma_correo]||directSubjects.es} · CJM Group`:`${record.idioma_correo==='en'?'Thank you for visiting us at':record.idioma_correo==='fr'?'Merci de votre visite à':record.idioma_correo==='pt'?'Agradecemos a sua visita em':'Gracias por visitarnos en'} ${fairContextLabel(mailRecord)} · CJM Group`;
      const previewNotice = testDelivery
        ? `<div style="padding:14px 18px;background:#fff5d6;border:1px solid #e6c779;font:14px Arial,sans-serif;color:#493800"><strong>MODO PRUEBA: no enviado al destinatario final.</strong> Destinatario previsto: ${escapeHtml(intendedRecipient)}</div>`
        : '';
      const html = mailHtml(mailRecord,purpose==='INTERNO');
      try {
        await outgoing.sendMail({ from:senderAddress, to:notification.destinatario,
          replyTo:replyAddress, messageId:notification.message_id,
          subject:prepareFeriasMailSubject(originalSubject,testDelivery),
          html:previewNotice ? html.replace(/(<body\b[^>]*>)/i, `$1${previewNotice}`) : html,

        });
        await pool.query(`UPDATE ferias_correos SET estado='ENVIADO',enviado_at=now() WHERE id=$1 AND estado='ENVIANDO'`,[notification.id]);
      } catch(e) {
        // Even if SMTP times out, it might have delivered. Do not auto-retry.
        await pool.query(`UPDATE ferias_correos SET estado='REVISAR',error_codigo=$2 WHERE id=$1 AND estado='ENVIANDO'`,
          [notification.id,text(e.code || e.name || 'SMTP_ERROR').slice(0,80)]);
      }
    }
    await withTransaction(pool,async db=>{
      await db.query('SELECT id FROM ferias_solicitudes WHERE id=$1 FOR UPDATE',[id]);
      const {rows:notifications}=await db.query('SELECT destino_tipo,estado FROM ferias_correos WHERE solicitud_id=$1',[id]);
      const complete=notifications.length>0&&notifications.every(m=>m.estado==='ENVIADO');
      const status=complete?'NOTIFICADA':notifications.some(m=>m.estado==='PENDIENTE'||m.estado==='ENVIANDO')?'PENDIENTE_EMAIL':'REVISAR_EMAIL';
      await db.query("UPDATE ferias_solicitudes SET estado=$2,updated_at=now() WHERE id=$1 AND estado<>'REGISTRADA_ERP'",[id,status]);
    });
  }
  async function sendUnsent(id,user) {
    if(!['admin','administracion'].includes(text(user?.role).toLowerCase()))
      throw error('Solo Administración puede reenviar correos pendientes.',403);
    if(!isFairRequestKey(id))throw error('Solicitud no encontrada.',404);
    if(!mailReady) throw error('Configura la cuenta SMTP de Ferias (FERIAS_EMAIL_USER y FERIAS_EMAIL_PASS, o EMAIL_USER y EMAIL_PASS autorizados).',503);
    // Solo envía mensajes PENDIENTES: nunca ENVIANDO ni REVISAR, porque
    // el servidor puede haber recibido una confirmación incierta de SMTP.
    await dispatch(id,user);
    return getStatus(id,user);
  }
  async function reviewUncertainMail(id,input,user){
    if(!isFairAdmin(user))throw error('Solo Administración puede revisar correos.',403);
    if(!isFairRequestKey(id)||input?.confirmed!==true)throw error('Confirma que has revisado el resultado del envío.');
    await withTransaction(pool,async db=>{
      const {rows}=await db.query('SELECT estado FROM ferias_solicitudes WHERE id=$1 FOR UPDATE',[id]);
      if(!rows.length||rows[0].estado==='REGISTRADA_ERP')throw error('Solicitud no disponible para revisión.',409);
      const result=await db.query(`UPDATE ferias_correos SET estado='REVISAR',error_codigo='REVISION_MANUAL'
        WHERE solicitud_id=$1 AND estado='ENVIANDO' AND (inicio_envio_at IS NULL OR inicio_envio_at < now()-interval '10 minutes')`,[id]);
      if(!result.rowCount)throw error('No hay envíos inciertos antiguos. Espera al menos diez minutos desde el inicio del envío.',409);
      await db.query(`UPDATE ferias_solicitudes SET estado=CASE WHEN EXISTS(SELECT 1 FROM ferias_correos WHERE solicitud_id=$1 AND estado IN ('PENDIENTE','ENVIANDO')) THEN 'PENDIENTE_EMAIL' ELSE 'REVISAR_EMAIL' END,updated_at=now() WHERE id=$1`,[id]);
    });
    return getStatus(id,user);
  }
  async function markRegistered(id, input, user) {
    if(!['admin','administracion'].includes(text(user?.role).toLowerCase()))
      throw error('Solo Administración puede finalizar la gestión del ERP.',403);
    if(!isFairRequestKey(id))throw error('Solicitud no encontrada.',404);
    const erpReference=text(input?.erpReference).slice(0,100);
    if(!erpReference || input?.stockSyncConfirmed!==true)
      throw error('Indica la referencia del ERP y confirma que has comprobado stock y pendientes actualizados.');
    return withTransaction(pool,async db=>{
      const {rows:records}=await db.query('SELECT tipo,estado FROM ferias_solicitudes WHERE id=$1 FOR UPDATE',[id]);
      if(!records.length||records[0].tipo!=='PEDIDO'||records[0].estado==='REGISTRADA_ERP')throw error('No se puede cerrar esa solicitud. Comprueba que sea un pedido pendiente y no esté ya registrado.',409);
      const {rows:active}=await db.query("SELECT id FROM ferias_correos WHERE solicitud_id=$1 AND estado='ENVIANDO'",[id]);
      if(active.length)throw error('Hay correos en envío o con resultado incierto. Revisa su estado antes de finalizar.',409);
      await db.query("UPDATE ferias_correos SET estado='CANCELADO' WHERE solicitud_id=$1 AND estado='PENDIENTE'",[id]);
      const {rows}=await db.query(`UPDATE ferias_solicitudes
        SET estado='REGISTRADA_ERP',erp_referencia=$2,registrado_erp_por=$3,registrado_erp_at=now(),updated_at=now()
        WHERE id=$1 RETURNING id,estado,erp_referencia`,[id,erpReference,normalizeUser(user)]);
      return rows[0];
    });
  }
  async function listRecent(user, query={}) {
    const admin=isFairAdmin(user);
    const page=Math.min(10000,Math.max(1,Number.parseInt(query.page,10)||1));
    const limit=25;
    const origin=['FERIA','DIRECTO'].includes(query.origen)?query.origen:null;
    const type=['CONTACTO','PEDIDO'].includes(query.tipo)?query.tipo:null;
    const search=text(query.q).slice(0,100)||null;
    const state=['PENDIENTE_EMAIL','REVISAR_EMAIL','NOTIFICADA','REGISTRADA_ERP'].includes(query.estado)?query.estado:null;
    const mode=query.prueba==='true'?'test':query.prueba==='all'?'all':'real';
    const year=Number(query.edicion);
    const edition=Number.isInteger(year)&&year>=1900&&year<=2200?year:null;
    const fair=text(query.feria).slice(0,120)||null;
    const args=[admin,normalizeUser(user),origin,type,search,state,mode,edition,fair];
    const where=`FROM ferias_solicitudes f WHERE ($1::boolean OR f.usuario_id=$2)
      AND ($3::text IS NULL OR f.origen=$3) AND ($4::text IS NULL OR f.tipo=$4)
      AND ($5::text IS NULL OR f.cliente->>'company' ILIKE '%'||$5||'%' OR f.cliente_codigo ILIKE '%'||$5||'%' OR f.cliente->>'contact' ILIKE '%'||$5||'%')
      AND ($6::text IS NULL OR f.estado=$6)
      AND ($7::text='all' OR f.modo_prueba=($7::text='test'))
      AND ($8::integer IS NULL OR f.feria_edicion=$8)
      AND ($9::text IS NULL OR LOWER(BTRIM(f.feria))=LOWER(BTRIM($9)))`;
    const [listing,count]=await Promise.all([
      pool.query(`SELECT f.id,f.tipo,f.feria,f.feria_edicion,f.origen,f.modo_prueba,f.cliente_codigo,f.cliente->>'company' AS empresa,
        f.estado,f.created_at,f.comercial,f.representante_codigo,f.representante_nombre,f.erp_referencia,
        EXISTS(SELECT 1 FROM ferias_correos c WHERE c.solicitud_id=f.id AND c.estado='PENDIENTE') AS correos_pendientes
        ${where} ORDER BY f.created_at DESC,f.id DESC LIMIT $10 OFFSET $11`,[...args,limit,(page-1)*limit]),
      pool.query(`SELECT COUNT(*)::int AS total ${where}`,args)
    ]);
    return {requests:listing.rows,total:count.rows[0]?.total||0,page,limit};
  }
  async function listVisitors(query, user) {
    const scope = getFairVisitorScope(user, normalizeUserClientAccess(user));
    const page = Math.min(10000, Math.max(1, Number.parseInt(query?.page, 10) || 1));
    const limit = 25;
    const fair = text(query?.feria).slice(0, 120);
    const search = text(query?.q).slice(0, 100);
    const representative = text(query?.representante).slice(0, 60);
    const onlyMine = String(query?.soloMios || '') === 'true';
    const year=Number(query?.edicion);
    const edition=Number.isInteger(year)&&year>=1900&&year<=2200?year:null;
    const params = [scope.isAdmin && !onlyMine, scope.userId, scope.representatives,
      fair || null, search || null, representative || null, onlyMine,edition];
    const base = `FROM ferias_solicitudes f
      WHERE ($1::boolean OR f.usuario_id=$2 OR ($7::boolean IS FALSE AND f.representante_codigo=ANY($3::text[])))
        AND f.origen='FERIA' AND NOT f.modo_prueba
        AND ($8::integer IS NULL OR f.feria_edicion=$8)
        AND ($4::text IS NULL OR f.feria ILIKE '%'||$4||'%')
        AND ($5::text IS NULL OR f.cliente->>'company' ILIKE '%'||$5||'%'
          OR f.cliente->>'contact' ILIKE '%'||$5||'%'
          OR f.cliente_codigo ILIKE '%'||$5||'%'
          OR f.cliente->>'email' ILIKE '%'||$5||'%')
        AND ($6::text IS NULL OR f.representante_codigo=$6)`;
    const [listing, metrics] = await Promise.all([
      pool.query(`SELECT f.id, f.tipo, f.feria, f.feria_edicion, f.cliente_tipo, f.cliente_codigo,
          f.cliente->>'company' AS empresa, f.cliente->>'contact' AS contacto,
          f.cliente->>'email' AS email, f.cliente->>'phone' AS telefono,
          f.cliente->>'mobile' AS movil, f.usuario_id, f.registrador_username,
          f.comercial, f.representante_codigo, f.representante_nombre,
          f.estado, f.created_at
        ${base} ORDER BY f.created_at DESC, f.id DESC LIMIT $9 OFFSET $10`,
        [...params, limit, (page - 1) * limit]),
      pool.query(`SELECT COUNT(*)::int AS registros,
        COUNT(DISTINCT ${fairVisitorIdentitySQL})::int AS visitantes ${base}`, params),
    ]);
    return { visits:listing.rows, total:metrics.rows[0]?.registros || 0,
      visitors:metrics.rows[0]?.visitantes || 0, page, limit };
  }
  async function listFairs(user) {
    // Compartir únicamente el nombre de una feria, no datos de visitantes ni de otras carteras.
    getFairVisitorScope(user,normalizeUserClientAccess(user));
    const {rows}=await pool.query(`SELECT MIN(BTRIM(feria)) AS name,feria_edicion AS edition FROM ferias_solicitudes
      WHERE origen='FERIA' AND NOT modo_prueba
      GROUP BY LOWER(BTRIM(feria)),feria_edicion ORDER BY MAX(created_at) DESC LIMIT 100`);
    return rows;
  }
  async function listReportRepresentatives(user) {
    if (!isFairReportAdmin(user)) throw error('Solo el administrador puede consultar informes de ferias.',403);
    const scope=getFairVisitorScope(user,normalizeUserClientAccess(user));
    const {rows}=await pool.query(`WITH codes AS (
        SELECT BTRIM(codrepre::text) AS code FROM clientes WHERE COALESCE(UPPER(BTRIM(dadobaja::text)),'') <> 'S' AND NULLIF(BTRIM(codrepre::text),'') IS NOT NULL
        UNION SELECT BTRIM(representante_codigo) FROM ferias_solicitudes WHERE origen='FERIA' AND NOT modo_prueba AND cliente_tipo='NUEVO' AND NULLIF(BTRIM(representante_codigo),'') IS NOT NULL
      ) SELECT codes.code,
        (SELECT COUNT(*)::int FROM clientes c WHERE COALESCE(UPPER(BTRIM(c.dadobaja::text)),'') <> 'S' AND BTRIM(c.codrepre::text)=codes.code) AS clients,
        (SELECT CONCAT_WS(' ',NULLIF(BTRIM(u.nombre),'') ,NULLIF(BTRIM(u.apellido1),''),NULLIF(BTRIM(u.apellido2),''))
           FROM usuarios u WHERE BTRIM(u.codrepre::text)=codes.code
           ORDER BY u.id LIMIT 1) AS name
      FROM codes WHERE ($1::boolean OR codes.code=ANY($2::text[]))
      ORDER BY code`,[scope.isAdmin,scope.representatives]);
    if(scope.isAdmin) {
      const {rows:missing}=await pool.query(`SELECT
        (SELECT COUNT(*)::int FROM clientes WHERE COALESCE(UPPER(BTRIM(dadobaja::text)),'') <> 'S'
          AND NULLIF(BTRIM(codrepre::text),'') IS NULL) AS clientes,
        (SELECT COUNT(*)::int FROM ferias_solicitudes WHERE cliente_tipo='NUEVO' AND origen='FERIA' AND NOT modo_prueba
          AND NULLIF(BTRIM(representante_codigo),'') IS NULL) AS contactos`);
      if(Number(missing[0]?.clientes)||Number(missing[0]?.contactos))
        rows.push({code:'SIN_ASIGNAR',name:'Sin representante asignado (revisión)',clients:Number(missing[0]?.clientes||0)});
    }
    return rows;
  }
  async function getFairReport({fair,representativeCode,edition},user) {
    if (!isFairReportAdmin(user)) throw error('Solo el administrador puede descargar informes de ferias.',403);
    const scope=getFairVisitorScope(user,normalizeUserClientAccess(user));
    const code=text(representativeCode).slice(0,60);
    const unassigned=code==='SIN_ASIGNAR';
    const fairName=text(fair).slice(0,120);
    if(!fairName || !code) throw error('Selecciona la feria y el representante para descargar el informe.',400);
    if(!scope.isAdmin && !scope.representatives.includes(code))
      throw error('No tienes permiso para consultar la cartera de este representante.',403);
    const catalog=await listReportRepresentatives(user);
    const rep=catalog.find(r=>r.code===code);
    if(!rep) throw error('El representante no tiene clientes activos en la cartera autorizada.',404);
    const selectedEdition=edition==null||edition===''?null:Number(edition);
    if(selectedEdition!==null&&(!Number.isInteger(selectedEdition)||selectedEdition<1900||selectedEdition>2200))throw error('Selecciona una edición válida.');
    const check=await pool.query(`SELECT MIN(feria) AS feria,feria_edicion FROM ferias_solicitudes
      WHERE LOWER(BTRIM(feria))=LOWER(BTRIM($1)) AND origen='FERIA' AND NOT modo_prueba AND ($2::integer IS NULL OR feria_edicion=$2)
      GROUP BY feria_edicion ORDER BY feria_edicion DESC LIMIT 2`,[fairName,selectedEdition]);
    if(!check.rows.length) throw error('No hay registros de esta feria. Comprueba el nombre elegido.',404);
    if(check.rows.length>1)throw error('Selecciona el año de edición de la feria.',400);
    const year=check.rows[0].feria_edicion;
    const clientRows=await pool.query(`SELECT c.codclien::text AS codigo,
        COALESCE(c.razclien,'') AS empresa, COALESCE(c.localidad,'') AS localidad,
        COALESCE(c.codpais,'') AS pais, COALESCE(c.email,'') AS email
      FROM clientes c WHERE COALESCE(UPPER(BTRIM(c.dadobaja::text)),'') <> 'S'
        AND (($2::boolean AND NULLIF(BTRIM(c.codrepre::text),'') IS NULL) OR
          (NOT $2::boolean AND BTRIM(c.codrepre::text)=$1))
        ORDER BY c.razclien,c.codclien LIMIT 20001`,[code,unassigned]);
    if(clientRows.rows.length>20000) throw error('La cartera es demasiado grande para un único Excel.',413);
    const [known, newClients] = await Promise.all([
      pool.query(`SELECT f.* FROM ferias_solicitudes f
        JOIN clientes c ON BTRIM(f.cliente_codigo::text)=BTRIM(c.codclien::text)
        WHERE LOWER(BTRIM(f.feria))=LOWER(BTRIM($1)) AND f.origen='FERIA' AND NOT f.modo_prueba AND f.feria_edicion=$4
          AND f.cliente_tipo='EXISTENTE'
          AND (($3::boolean AND NULLIF(BTRIM(c.codrepre::text),'') IS NULL) OR
            (NOT $3::boolean AND BTRIM(c.codrepre::text)=$2))
          AND COALESCE(UPPER(BTRIM(c.dadobaja::text)),'') <> 'S'
        ORDER BY f.created_at LIMIT 20001`,[fairName,code,unassigned,year]),
      pool.query(`SELECT f.* FROM ferias_solicitudes f
        WHERE LOWER(BTRIM(f.feria))=LOWER(BTRIM($1)) AND f.origen='FERIA' AND NOT f.modo_prueba AND f.feria_edicion=$4
          AND f.cliente_tipo='NUEVO'
          AND (($3::boolean AND NULLIF(BTRIM(f.representante_codigo::text),'') IS NULL) OR
            (NOT $3::boolean AND BTRIM(f.representante_codigo::text)=$2))
        ORDER BY f.created_at LIMIT 20001`,[fairName,code,unassigned,year]),
    ]);
    if(known.rows.length>20000 || newClients.rows.length>20000)
      throw error('La feria tiene demasiados registros. Solicita un informe por periodos.',413);
    return buildFairRepresentativeReport({fair:check.rows[0].feria,edition:year,representativeCode:code,
      representativeName:rep.name || `Comercial ${code}`,clients:clientRows.rows,
      submissions:known.rows,newSubmissions:newClients.rows});
  }
  async function exportFairReport(filters,user) {
    const report=await getFairReport(filters,user);
    const language=filters.language === 'pt' ? 'pt' : 'es';
    const {default:XLSX}=await import('xlsx-js-style');
    return {buffer:createFairRepresentativeWorkbook(report,XLSX,language),
      filename:`CJM_Feria_${report.fair.replace(/[^a-z0-9_-]/gi,'_').slice(0,35)}_${report.edition}_Comercial_${report.representativeCode.replace(/[^a-z0-9_-]/gi,'_')}${language==='pt'?'_pt':''}.xlsx`,
      summary:report.summary};
  }
  async function getStatus(id,user) {
    if(!isFairRequestKey(id))throw error('Solicitud no encontrada.',404);
    const { rows }=await pool.query('SELECT id,tipo,feria,feria_edicion,origen,modo_prueba,usuario_id,comercial,registrador_username,representante_codigo,representante_nombre,estado,created_at,cliente,lineas,observaciones,entrega_solicitada,direccion_entrega,erp_referencia FROM ferias_solicitudes WHERE id=$1',[id]);
    const found=rows[0];
    if (!found || (found.usuario_id !== normalizeUser(user) && !isFairAdmin(user))) throw error('Solicitud no encontrada.',404);
    const { rows: mails }=await pool.query("SELECT destino_tipo,estado,(estado='ENVIANDO' AND (inicio_envio_at IS NULL OR inicio_envio_at < now()-interval '10 minutes')) AS revisable FROM ferias_correos WHERE solicitud_id=$1 ORDER BY destino_tipo",[id]);
    return { id:found.id, type:found.tipo, fair:found.feria, edition:found.feria_edicion, origin:found.origen,testMode:found.modo_prueba,status:found.estado, mails, createdAt:found.created_at,
      client:found.cliente,lines:found.lineas,observations:found.observaciones,requestedDelivery:found.entrega_solicitada,deliveryAddress:found.direccion_entrega,erpReference:found.erp_referencia,
      registrar:found.comercial, registrarUsername:found.registrador_username,
      representativeCode:found.representante_codigo, representativeName:found.representante_nombre };
  }
  async function getStatusByKey(key,user) {
    if(!isFairRequestKey(key))throw error('Solicitud no encontrada.',404);
    const {rows}=await pool.query('SELECT id FROM ferias_solicitudes WHERE request_key=$1 AND usuario_id=$2',[key,normalizeUser(user)]);
    if(!rows.length)throw error('Todavía no consta una solicitud guardada.',404);
    return getStatus(rows[0].id,user);
  }
  async function getDraft(user){
    const id=normalizeUser(user);if(!id)throw error('No autenticado.',401);
    await pool.query("DELETE FROM ferias_borradores WHERE usuario_id=$1 AND updated_at<=now()-interval '7 days'",[id]);
    const {rows}=await pool.query(`SELECT request_key,datos,updated_at FROM ferias_borradores WHERE usuario_id=$1
      AND updated_at>now()-interval '7 days' ORDER BY updated_at DESC LIMIT 1`,[id]);
    const found=rows[0];
    if(!found)return null;
    const draft=sanitizeFairDraft(found.datos);
    if(!draft.lines.length)return {...found,datos:draft};
    const {rows:products}=await pool.query(`SELECT UPPER(TRIM(codprodu::text)) AS code, TRIM(COALESCE(codtipo::text,'')) AS "productType", TRIM(COALESCE(codfamil::text,'')) AS "productFamily", COALESCE(desprodu,'') AS description
      FROM productos WHERE UPPER(TRIM(codprodu::text))=ANY($1::text[])`,[draft.lines.map(line=>line.code.trim().toUpperCase())]);
    const {draft:updated,unitCorrections}=reconcileFairDraftUnits(draft,products);
    return {...found,datos:updated,unitCorrections};
  }
  async function saveDraft(input,user){
    const id=normalizeUser(user),key=text(input?.requestKey);
    if(!id||!isFairRequestKey(key)||!input.draft||typeof input.draft!=='object'||Array.isArray(input.draft))throw error('Borrador no válido.');
    // Whitelist form fields only; no images, credentials, or responses.
    const draft=sanitizeFairDraft(input.draft);
    const encoded=JSON.stringify(draft);
    if(Buffer.byteLength(encoded)>100000)throw error('Borrador demasiado grande.',413);
    return withTransaction(pool,async db=>{
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[key]);
      const {rows}=await db.query('SELECT usuario_id FROM ferias_solicitudes WHERE request_key=$1',[key]);
      if(rows.length)return {saved:false};
      await db.query(`INSERT INTO ferias_borradores(usuario_id,request_key,datos) VALUES($1,$2,$3::jsonb)
        ON CONFLICT(usuario_id,request_key) DO UPDATE SET datos=excluded.datos,updated_at=now()`,[id,key,encoded]);
      await db.query("DELETE FROM ferias_borradores WHERE usuario_id=$1 AND updated_at < now()-interval '7 days'",[id]);
      return {saved:true};
    });
  }
  async function deleteDraft(key,user){
    if(!isFairRequestKey(key))throw error('Borrador no válido.');
    await pool.query('DELETE FROM ferias_borradores WHERE usuario_id=$1 AND request_key=$2',[normalizeUser(user),key]);
    return {deleted:true};
  }
  return { lookupClients, getDeliveryAddresses, searchProducts, checkAvailability, storeSubmission, dispatch, getStatus,getStatusByKey,getDraft,saveDraft,deleteDraft, listRecent, listVisitors, listFairs, listReportRepresentatives, getFairReport, exportFairReport, markRegistered, sendUnsent,reviewUncertainMail, mailReady,
    mailTestMode: mailPolicy.testMode, mailTestRecipient: mailPolicy.testMailbox };
}
