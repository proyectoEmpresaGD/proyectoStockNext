import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {normalizeFairSubmission, fairContextLabel, mailHtml, summarizeFairInventory} from '../services/feriasRules.js';
import * as rules from '../services/feriasRules.js';
import * as mailRules from '../services/feriasMailRouting.js';
import * as visitorRules from '../services/feriasVisitorRegistry.js';
import {withTransaction} from '../db/withTransaction.js';
import {buildFairRepresentativeReport} from '../services/feriasReport.js';
import {sanitizeFairDraft, fairDraftHasContent} from '../../shared/feriasDraft.js';
import {fairProductUnit, reconcileFairDraftUnits} from '../../shared/feriasProductUnits.js';
import {fairCustomerError} from '../../src/features/ferias/mobileFlow.js';
import {requestFerias} from '../../src/utils/feriasApi.js';

const requestKey='b6215429-fda5-4379-80ba-fc358b7136c0';
const form={requestKey,type:'PEDIDO',origin:'DIRECTO',fair:'',clientKind:'NUEVO',privacyConfirmed:true,
  client:{company:'Empresa de prueba',contact:'Ana López',email:'ana@example.com'},
  lines:[{code:'ARE02444',quantity:2.5,unit:'m',agreedPrice:30,currency:'EUR'}],thankYou:true};
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');

test('papel y todos los muestrarios en unidades, tejido 101 en metros y otros tipos conservan selección manual',()=>{
  assert.equal(fairProductUnit(' 103 '),'ud');assert.equal(fairProductUnit(101),'m');
  for(const type of ['105','106','107','108','109'])assert.equal(fairProductUnit(type),'ud');
  assert.equal(fairProductUnit('102'),'');assert.equal(fairProductUnit(undefined),'');
  assert.equal(fairProductUnit('101','QUALITY SAMPLE DAISY EGGSHELL','115'),'ud');
  assert.equal(fairProductUnit('101','QUALITY SAMPLE GRASSLAND OFF WHITE','274'),'ud');
  assert.equal(fairProductUnit('107','SQUARE SAMPLE DOVES SIKL'),'ud');
  assert.equal(fairProductUnit('904','COLECCIÓN ARENA STRATOS','300'),'ud');
  assert.equal(fairProductUnit('','CARRÉ GAME HARBOUR'),'ud');
  assert.equal(fairProductUnit('101','ALPHONSE VAN GOGH','253'),'m');
  const products=[{code:'PAP1',description:'Papel',productType:'103'},{code:'TEJ1',description:'Tejido',productType:'101'}];
  const lines=[{code:'PAP1',quantity:2,unit:'ud'},{code:'TEJ1',quantity:2.5,unit:'m'}];
  assert.deepEqual(rules.validateFairProductLines(lines,products).map(l=>l.unit),['ud','m']);
  assert.throws(()=>rules.validateFairProductLines([{...lines[0],unit:'m'}],products),/se solicita en unidades/);
  assert.throws(()=>rules.validateFairProductLines([{...lines[0],quantity:2.5}],products),/enteros/);
  assert.throws(()=>rules.validateFairProductLines([{...lines[1],unit:'ud',quantity:2}],products),/se solicita en metros/);
  const page=read('src/pages/FeriasPage.jsx');
  assert.match(page,/unit:fairProductUnit\(p.productType,p.description,p.productFamily\)/);
  assert.match(page,/automaticUnit\?<input[^>]*readOnly/);
});

test('todas las muestras se validan por unidades enteras incluso si el tipo ERP es tejido',()=>{
  const products=[
    {code:'PER1',productType:'105',description:'PERCHA DEMO'},
    {code:'LIB1',productType:'106',description:'LIBRO DEMO'},
    {code:'CUT1',productType:'107',description:'CUTTING DEMO'},
    {code:'QUA1',productType:'108',description:'QUALITY SAMPLE DEMO'},
    {code:'CAR1',productType:'109',description:'CARRE GAME DEMO'},
    {code:'QUA2',productType:'101',description:'QUALITY SAMPLE DAISY EGGSHELL',productFamily:'115'},
    {code:'QUA3',productType:'101',description:'QUALITY SAMPLE GRASSLAND OFF WHITE',productFamily:'274'},
    {code:'COL1',productType:'904',description:'COLECCIÓN ARENA STRATOS',productFamily:'300'},
  ];
  const lines=products.map(p=>({code:p.code,unit:'ud',quantity:2}));
  assert.equal(rules.validateFairProductLines(lines,products).length,products.length);
  for(const line of lines){
    assert.throws(()=>rules.validateFairProductLines([{...line,unit:'m'}],products),/se solicita en unidades/);
    assert.throws(()=>rules.validateFairProductLines([{...line,quantity:1.5}],products),/enteros/);
  }
  const old=sanitizeFairDraft({lines:[{code:'QUA2',unit:'m',quantity:'2.5',agreedPrice:'10'}]});
  const {draft,unitCorrections}=reconcileFairDraftUnits(old,products);
  assert.deepEqual(unitCorrections,['QUA2']);assert.equal(draft.lines[0].unit,'ud');assert.equal(draft.lines[0].quantity,'');
  assert.equal(sanitizeFairDraft(draft).lines[0].productFamily,'115');
});

test('recuperar borrador consulta el tipo actual y nunca convierte silenciosamente metros en unidades',()=>{
  const original=sanitizeFairDraft({lines:[{code:'PAP1',unit:'m',quantity:'2,5',agreedPrice:'20'},{code:'TEJ1',unit:'m',quantity:'2,5',agreedPrice:'30'},{code:'LIB1',unit:'ud',quantity:'3'}]});
  const {draft,unitCorrections}=reconcileFairDraftUnits(original,[{code:'PAP1',productType:'103'},{code:'TEJ1',productType:'101'},{code:'LIB1',productType:'106'}]);
  assert.deepEqual(unitCorrections,['PAP1']);
  assert.equal(draft.lines[0].unit,'ud');assert.equal(draft.lines[0].quantity,'');assert.equal(draft.lines[0].agreedPrice,'');
  assert.equal(draft.lines[1].quantity,'2,5');assert.equal(draft.lines[1].productType,'101');assert.equal(draft.lines[2].unit,'ud');
  assert.equal(sanitizeFairDraft(draft).lines[0].productType,'103');
});

test('pedido directo usa las mismas líneas, privacidad y validación de pedido sin feria',()=>{
  const d=normalizeFairSubmission({...form,fair:'Feria accidental',edition:2026});
  assert.equal(d.origin,'DIRECTO');assert.equal(d.fair,'');assert.equal(d.edition,null);
  assert.deepEqual(d.lines,[{code:'ARE02444',quantity:2.5,unit:'m',agreedPrice:30,currency:'EUR'}]);
  assert.throws(()=>normalizeFairSubmission({...form,type:'CONTACTO'}),/Fuera de feria/);
  assert.throws(()=>normalizeFairSubmission({...form,privacyConfirmed:false}),/Confirma/);
  assert.throws(()=>normalizeFairSubmission({...form,lines:[]}),/artículos/);
  const existing=normalizeFairSubmission({...form,clientKind:'EXISTENTE',clientCode:'00012',client:{}});
  assert.equal(existing.client.code,'00012');
});
test('feria requiere edición válida y la edición distingue el contexto',()=>{
  assert.throws(()=>normalizeFairSubmission({...form,origin:'FERIA',fair:'Paris',edition:0}),/edición/);
  const d=normalizeFairSubmission({...form,origin:'FERIA',fair:'Paris',edition:'2025'});
  assert.equal(d.edition,2025);assert.match(fairContextLabel(d),/Paris.*2025/);
  assert.equal(fairContextLabel(normalizeFairSubmission(form)),'Pedido directo');
});
test('el agradecimiento directo no afirma una visita ni confirma pedido ERP',()=>{
  const record={...normalizeFairSubmission(form),id:'directo-1',salesperson:'QA'};
  assert.match(mailHtml(record,false),/Hemos recibido tu solicitud de pedido/);
  assert.doesNotMatch(mailHtml(record,false),/Gracias por visitarnos/);
  assert.match(mailHtml({...record,language:'en'},false),/order request/);
  assert.match(mailHtml({...record,language:'fr'},false),/demande de commande/);
  assert.match(mailHtml({...record,language:'pt'},false),/pedido de encomenda/);
  assert.match(mailHtml(record,true),/Pedido directo/);
  assert.match(mailHtml(record,true),/no genera ni reserva pedidos automáticamente/);
});
test('el asistente móvil permite cliente y pedido directo sin obligar a elegir feria',()=>{
  const input={registrarName:'QA',hasAssignedRepresentative:true,kind:'NUEVO',clientCode:'',
    client:{company:'Demo',contact:'Ana',email:'ana@example.com',phone:'',mobile:''},
    validClientEmail:true,privacy:true,origin:'DIRECTO',fair:'',edition:''};
  assert.equal(fairCustomerError(input),'');
  assert.notEqual(fairCustomerError({...input,origin:'FERIA'}),'');
  assert.notEqual(fairCustomerError({...input,privacy:false}),'');
});
test('borrador conserva datos y cantidades incompletas, pero excluye fotos y secretos',()=>{
  const draft=sanitizeFairDraft({...form,kind:'NUEVO',mobileStep:'order',client:{...form.client,token:'secreto'},
    lines:[{...form.lines[0],quantity:'2,',image:'base64',unexpected:'X'}],photos:['base64'],token:'secreto'});
  assert.equal(draft.origin,'DIRECTO');assert.equal(draft.mobileStep,'order');assert.equal(draft.lines[0].quantity,'2,');
  assert.equal(draft.client.email,'ana@example.com');assert.ok(fairDraftHasContent(draft));
  assert.doesNotMatch(JSON.stringify(draft),/secreto|base64|unexpected/);
  assert.equal(fairDraftHasContent(sanitizeFairDraft({})),false);
});
test('stock nulo, vacío o ambiguo no equivale a cero; cero medido sí',()=>{
  const products=[{code:'ARE02444',description:'Tejido',obsolete:'N'}];
  const result=value=>summarizeFairInventory(['ARE02444'],[{codprodu:'ARE02444',stockactual:value,stocktotal:value}],[],[],products)[0];
  for(const value of [null,undefined,'',' '])assert.equal(result(value).available,null);
  assert.equal(result('0').available,0);assert.equal(result('15.5').available,15.5);
});
test('informe ordena fechas cronológicamente, incluyendo cambio de mes y de año',()=>{
  const record=(id,created_at)=>({id,created_at,tipo:'PEDIDO',cliente_tipo:'EXISTENTE',cliente_codigo:'001',cliente:{company:'Demo'},lineas:[]});
  const rows=[record('b','2026-02-01T10:00:00Z'),record('a','2026-01-31T23:00:00Z'),record('c','2026-12-01T09:00:00Z')];
  const result=buildFairRepresentativeReport({fair:'Paris',edition:2026,representativeCode:'01',clients:[{codigo:'001',empresa:'Demo'}],submissions:rows,newSubmissions:[]});
  assert.equal(result.edition,2026);assert.deepEqual(result.orders.map(x=>x.requestId),['a','b','c']);
  assert.match(result.clients[0].firstVisit,/2026-02-01 00:00/);assert.match(result.clients[0].lastVisit,/2026-12-01/);
});
test('la recuperación distingue un 404 de una solicitud guardada con datos distintos',async()=>{
  await assert.rejects(requestFerias({path:'/solicitudes/clave/'+requestKey,fetchImpl:async()=>({ok:false,status:404,json:async()=>({message:'No existe'})})}),e=>e.status===404);
  await assert.rejects(requestFerias({path:'/solicitudes',fetchImpl:async()=>({ok:false,status:409,json:async()=>({message:'Conflicto',code:'FERIAS_REQUEST_CHANGED'})})}),e=>e.status===409&&e.code==='FERIAS_REQUEST_CHANGED');
});
test('migración y consultas excluyen pruebas y directos de visitas e informes, y aíslan borradores',()=>{
  const sql=read('server/sql/ferias_003_ediciones_directos_borradores.sql');
  const service=read('server/services/feriasService.js');
  assert.match(sql,/origen='DIRECTO' AND tipo='PEDIDO' AND feria='' AND feria_edicion IS NULL/);
  assert.match(sql,/PRIMARY KEY \(usuario_id,request_key\)/);
  assert.match(sql,/message_id LIKE '<feria-test-%'/);
  for(const fn of ['listVisitors','listFairs','getFairReport']){
    const body=service.split('async function '+fn)[1].split('async function ')[0];
    assert.match(body,/origen='FERIA'/);assert.match(body,/NOT (?:f\.)?modo_prueba/);
  }
  assert.match(service,/DELETE FROM ferias_borradores WHERE usuario_id=\$1 AND request_key=\$2/);
  assert.match(service,/SELECT estado FROM ferias_solicitudes WHERE id=\$1 FOR UPDATE/);
  assert.match(service,/payload_hash!==payloadHash/);
});
test('buscador común ejecuta la misma búsqueda por tokens de Stock y amplía marca y colección solo para Ferias',async()=>{
  const model=read('server/models/Postgres/productos.js');
  const method=model.slice(model.indexOf('static async search('),model.indexOf('static async getByCodFamil('));
  const calls=[];
  const pool={query:async(sql,params)=>{calls.push({sql,params});return {rows:[{codprodu:'ARE02444',desprodu:'ALPHONSE VAN GOGH'}]}}};
  const Product=new Function('pool',`return class Product { ${method} }`)(pool);
  const stock=await Product.search({query:'ALPHONSE GOGH'});
  const fair=await Product.search({query:'ALPHONSE GOGH',includeCatalogFields:true,activeOnly:true});
  assert.deepEqual(stock,fair);assert.deepEqual(calls[0].params.slice(0,2),['%ALPHONSE%','%GOGH%']);
  assert.match(calls[0].sql,/ILIKE \$1.*AND.*ILIKE \$2/);
  assert.doesNotMatch(calls[0].sql,/p\.coleccion/);
  assert.match(calls[1].sql,/p\.coleccion/);assert.match(calls[1].sql,/p\.codmarca/);assert.match(calls[1].sql,/p\.obsoleto/);
});

test('servicio ejecuta pedido directo, deduplicación, recuperación, notificación y cierre con dependencias simuladas',async()=>{
  // Ejecutar el cuerpo real del servicio sin importar el pool de producción ni SMTP.
  const source=read('server/services/feriasService.js').replace(/^import .*;\r?\n/gm,'').replace('export function createFairService','function createFairService');
  const deps={...rules,...mailRules,...visitorRules,withTransaction,randomUUID,createHash,sanitizeFairDraft,fairProductUnit,reconcileFairDraftUnits,
    normalizeUserClientAccess:()=>({}),ClienteModel:{},StockModel:{},ProductModel:{},nodemailer:{}};
  const create=new Function(...Object.keys(deps),source+'\nreturn createFairService;')(...Object.values(deps));
  const user={id:10,role:'comercial',codrepre:'01',username:'qa',nombre:'QA'};
  const admin={id:20,role:'administracion'};
  let record=null;const mails=[],sent=[],drafts=new Map();let searched;
  const query=async(sql,params=[])=>{
    const s=sql.replace(/\s+/g,' ').trim();const rows=(...r)=>({rows:r,rowCount:r.length});
    if(['BEGIN','COMMIT','ROLLBACK'].includes(s)||s.startsWith('SELECT pg_advisory'))return rows();
    if(s.startsWith('SELECT COUNT(*) FILTER'))return rows({recent:0,daily:0});
    if(s.startsWith('SELECT usuario_id FROM ferias_solicitudes')||s.startsWith('SELECT id, estado, usuario_id,payload_hash'))return record?.request_key===params[0]?rows(record):rows();
    if(s.startsWith('INSERT INTO ferias_borradores')){drafts.set(params[0]+'|'+params[1],JSON.parse(params[2]));return rows();}
    if(s.startsWith('DELETE FROM ferias_borradores')){if(params.length===2)drafts.delete(params[0]+'|'+params[1]);return rows();}
    if(s.startsWith('SELECT request_key,datos,updated_at FROM ferias_borradores'))return drafts.has(params[0]+'|'+requestKey)?rows({request_key:requestKey,datos:drafts.get(params[0]+'|'+requestKey)}):rows();
    if(s.startsWith('SELECT UPPER(TRIM(pr.codprodu::text))'))return rows();
    if(s.startsWith('SELECT UPPER(TRIM(codprodu::text))'))return rows(...[{code:'ARE02444',description:'ALPHONSE VAN GOGH',obsolete:'N',productType:'101'},{code:'PAP1',description:'Papel de prueba',obsolete:'N',productType:'103'},{code:'QUA2',description:'QUALITY SAMPLE DAISY EGGSHELL',obsolete:'N',productType:'101',productFamily:'115'}].filter(p=>params[0].includes(p.code)));
    if(s.startsWith('INSERT INTO ferias_solicitudes')){
      const [id,request_key,tipo,feria,usuario_id,comercial,registrador_username,representante_codigo,representante_nombre,cliente_tipo,cliente_codigo,cliente,lineas,observaciones,entrega_solicitada,direccion_entrega,enviar_agradecimiento,idioma_correo,origen,feria_edicion,modo_prueba,privacidad_confirmada,payload_hash]=params;
      record={id,request_key,tipo,feria,usuario_id,comercial,registrador_username,representante_codigo,representante_nombre,cliente_tipo,cliente_codigo,cliente:JSON.parse(cliente),lineas:JSON.parse(lineas),observaciones,entrega_solicitada,direccion_entrega,enviar_agradecimiento,idioma_correo,origen,feria_edicion,modo_prueba,privacidad_confirmada,payload_hash,estado:'PENDIENTE_EMAIL'};return rows();
    }
    if(s.startsWith('INSERT INTO ferias_correos')){const [id,solicitud_id,destino_tipo,destinatario,message_id]=params;mails.push({id,solicitud_id,destino_tipo,destinatario,message_id,estado:'PENDIENTE'});return rows();}
    if(s.startsWith('SELECT id FROM ferias_solicitudes WHERE request_key='))return record?.request_key===params[0]&&record.usuario_id===params[1]?rows(record):rows();
    if(s.includes('FROM ferias_solicitudes WHERE id=$1')&&s.startsWith('SELECT'))return record?.id===params[0]?rows(record):rows();
    if(s.startsWith('UPDATE ferias_correos SET estado=\'ENVIANDO\'')){const m=mails.find(m=>m.solicitud_id===params[0]&&m.destino_tipo===params[1]&&m.estado==='PENDIENTE');if(!m)return rows();m.estado='ENVIANDO';return rows(m);}
    if(s.startsWith('UPDATE ferias_correos SET estado=\'ENVIADO\'')){mails.find(m=>m.id===params[0]).estado='ENVIADO';return rows();}
    if(s.startsWith('SELECT id FROM ferias_correos'))return rows(...mails.filter(m=>m.estado==='ENVIANDO'));
    if(s.startsWith('SELECT destino_tipo,estado'))return rows(...mails);
    if(s.startsWith('UPDATE ferias_solicitudes SET modo_prueba')){record.modo_prueba=true;return rows();}
    if(s.startsWith('UPDATE ferias_solicitudes SET estado=$2')){record.estado=params[1];return rows();}
    if(s.startsWith('UPDATE ferias_correos SET estado=\'CANCELADO\'')){for(const m of mails)if(m.estado==='PENDIENTE')m.estado='CANCELADO';return rows();}
    if(s.startsWith('UPDATE ferias_solicitudes SET estado=\'REGISTRADA_ERP\'')){record.estado='REGISTRADA_ERP';record.erp_referencia=params[1];record.registrado_erp_por=params[2];return rows(record);}
    throw Error('SQL simulado no reconocido: '+s);
  };
  const pool={query,connect:async()=>({query,release(){}})};
  const service=create({pool,mailer:{sendMail:async m=>sent.push(m)},stockReader:async({codes})=>codes.map(codprodu=>({codprodu,stockactual:15,stocktotal:15})),productModel:{search:async args=>{searched=args;return [{codprodu:'ARE02444',desprodu:'ALPHONSE VAN GOGH',codtipo:'101'},{codprodu:'PAP1',desprodu:'Papel',codtipo:'103'},{codprodu:'QUA2',desprodu:'QUALITY SAMPLE DAISY EGGSHELL',codtipo:'101',codfamil:'115'},{codprodu:'are02444'},{codprodu:'OLD',obsoleto:'S'}]}},env:{EMAIL_USER:'fixture',EMAIL_PASS:'fixture',FERIAS_EMAIL_TEST_MODE:'true'}});
  assert.deepEqual((await service.searchProducts('ALPHONSE GOGH')).map(x=>[x.code,x.unit]),[['ARE02444','m'],['PAP1','ud'],['QUA2','ud']]);assert.equal(searched.includeCatalogFields,true);
  const mixedForm={...form,lines:[...form.lines,{code:'PAP1',quantity:3,unit:'ud'},{code:'QUA2',quantity:4,unit:'ud'}]};
  const wrongSample={...form,lines:[{code:'QUA2',quantity:2.5,unit:'m'}]};
  const wrongPaper={...mixedForm,lines:[...form.lines,{code:'PAP1',quantity:3,unit:'m'}]};
  assert.equal((await service.saveDraft({requestKey,draft:{...wrongPaper,kind:'NUEVO'}},user)).saved,true);
  const recovered=await service.getDraft(user);assert.equal(recovered.datos.lines[1].unit,'ud');assert.equal(recovered.datos.lines[1].quantity,'');assert.deepEqual(recovered.unitCorrections,['PAP1']);
  await assert.rejects(service.checkAvailability(wrongPaper.lines),/se solicita en unidades/);
  await assert.rejects(service.checkAvailability(wrongSample.lines),/se solicita en unidades/);
  assert.equal((await service.checkAvailability(mixedForm.lines)).canSubmit,true);
  await assert.rejects(service.storeSubmission(wrongPaper,user),/se solicita en unidades/);
  await assert.rejects(service.storeSubmission(wrongSample,user),/se solicita en unidades/);
  const created=await service.storeSubmission(mixedForm,user);assert.equal(created.existing,false);assert.equal(record.origen,'DIRECTO');assert.equal(record.feria_edicion,null);assert.equal(drafts.size,0);assert.deepEqual(record.lineas.map(l=>l.unit),['m','ud','ud']);
  assert.equal((await service.storeSubmission(mixedForm,user)).existing,true);
  await assert.rejects(service.storeSubmission({...form,lines:[{code:'ARE02444',quantity:7,unit:'m'}]},user),e=>e.code==='FERIAS_REQUEST_CHANGED');
  await assert.rejects(service.getStatusByKey(requestKey,{id:99,role:'comercial'}),e=>e.status===404);
  assert.equal((await service.getStatusByKey(requestKey,user)).origin,'DIRECTO');
  assert.equal((await service.saveDraft({requestKey,draft:form},user)).saved,false);
  await service.sendUnsent(created.id,admin);assert.equal(sent.length,2);assert.ok(sent.every(m=>m.to===mailRules.FERIAS_TEST_MAILBOX&&m.subject.startsWith('[PRUEBA]')));
  assert.equal(record.estado,'NOTIFICADA');await service.sendUnsent(created.id,admin);assert.equal(sent.length,2);
  await assert.rejects(service.markRegistered(created.id,{erpReference:'TEST',stockSyncConfirmed:true},user),e=>e.status===403);
  await service.markRegistered(created.id,{erpReference:'TEST',stockSyncConfirmed:true},admin);assert.equal(record.estado,'REGISTRADA_ERP');assert.equal(record.registrado_erp_por,'20');
  await service.sendUnsent(created.id,admin);assert.equal(sent.length,2);
});
