import test from 'node:test';
import assert from 'node:assert/strict';
import {createFairCardOcr, resolveFairOcrConfig, FAIR_OCR_VERSION} from '../services/feriasOcr.js';
const image={name:'tarjeta.jpg',data:'data:image/jpeg;base64,'+Buffer.from([255,216,255,0,1]).toString('base64')};
test('extracción OCR correcta solo completa campos reconocidos',async()=>{
 const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'simulada'},fetchImpl:async()=>({ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({company:'Textiles',contact:'Ana'})}}]})})});
 const r=await ocr.extract(image);
 assert.equal(r.company,'Textiles');assert.equal(r.contact,'Ana');assert.equal(r.email,'');
});
test('sin configuración responde con mensaje manual, nunca envía imagen',async()=>{
 const ocr=createFairCardOcr({env:{},fetchImpl:async()=>{throw Error('no debe llamarse');}});
 await assert.rejects(ocr.extract(image),e=>e.status===503&&e.code==='FERIAS_OCR_NO_CONFIGURADO');
});
test('distingue timeout y limitación sin revelar secretos',async()=>{
 const env={NVIDIA_API_KEY:'secreto'};
 const timeout=createFairCardOcr({env,fetchImpl:async()=>{throw Object.assign(new Error('timeout'),{name:'TimeoutError'});}});
 await assert.rejects(timeout.extract(image),e=>e.status===504&&e.code==='FERIAS_OCR_TIMEOUT'&&!e.message.includes('secreto'));
 const limited=createFairCardOcr({env,fetchImpl:async()=>({status:429,ok:false})});
 await assert.rejects(limited.extract(image),e=>e.status===429&&e.code==='FERIAS_OCR_LIMITADO');
});

test('dos caras en una única petición conservan los datos complementarios',async()=>{
 let calls=0;
 const back={...image,data:'data:image/jpeg;base64,'+Buffer.from([255,216,255,1,2]).toString('base64')};
 const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'simulada'},fetchImpl:async(_url,options)=>{
  calls++;const payload=JSON.parse(options.body);const photos=payload.messages[1].content.filter(part=>part.type==='image_url');
  assert.deepEqual(photos.map(part=>part.image_url.url),[image.data,back.data]);
  return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({company:'Textiles',email:'ana@example.com'})}}]})};
 }});
 const result=await ocr.extract([image,back]);assert.equal(calls,1);assert.equal(result.company,'Textiles');assert.equal(result.email,'ana@example.com');
});
test('rechaza cero caras, tres caras y una segunda imagen inválida sin llamar al proveedor',async()=>{
 let calls=0;const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'simulada'},fetchImpl:async()=>{calls++;}});
 for(const input of [[],[image,image,image],[image,{data:'invalid'}]]) await assert.rejects(ocr.extract(input),e=>e.status===400);
 assert.equal(calls,0);
});

test('solicita JSON Schema y conserva campos de texto exactos, incluidos correos adicionales', async()=>{
 const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:' simulada ',FERIAS_OCR_MODEL:' modelo-test '},fetchImpl:async(_url,options)=>{
  const payload=JSON.parse(options.body);assert.equal(payload.model,'modelo-test');assert.equal(options.headers.Authorization,'Bearer simulada');
  assert.equal(payload.response_format.type,'json_schema');assert.equal(payload.response_format.json_schema.schema.properties.alternateEmail.type,'string');
  return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:'```json\n'+JSON.stringify({company:'Étoffes',postalCode:'00120',phone:'+33 01 00 00 00',alternateEmail:'other@example.com',billingEmail:'billing@example.com',email:'mal formado',unknown:'bad'})+'\n```'}}]})};
 }});
 const r=await ocr.extract(image);assert.equal(r.company,'Étoffes');assert.equal(r.postalCode,'00120');assert.equal(r.phone,'+33 01 00 00 00');assert.equal(r.alternateEmail,'other@example.com');assert.equal(r.billingEmail,'billing@example.com');assert.equal(r.email,'');assert.equal(r.unknown,undefined);
});
test('no declara éxito con respuesta vacía, ilegible o solo campos desconocidos',async()=>{
 for(const value of [{},{email:'invalid'},{unknown:'x'},{company:'  '}]){
  const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'test'},fetchImpl:async()=>({ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]})})});
  await assert.rejects(ocr.extract(image),e=>e.code==='FERIAS_OCR_SIN_DATOS'&&e.status===422);
 }
});
test('rechaza respuestas pendientes, truncadas y errores de modelo con mensajes específicos',async()=>{
 for(const [response,code] of [[{ok:true,status:202},'FERIAS_OCR_PENDIENTE'],[{ok:false,status:400},'FERIAS_OCR_MODELO'],[{ok:true,json:async()=>({choices:[{finish_reason:'length'}]})},'FERIAS_OCR_INCOMPLETO'],[{ok:true,json:async()=>{throw Object.assign(Error(),{name:'TimeoutError'})}},'FERIAS_OCR_TIMEOUT']]){
  const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'test'},fetchImpl:async()=>response});await assert.rejects(ocr.extract(image),e=>e.code===code);
 }
});

const okCard=()=>({ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({company:'Textiles',email:'ana@example.com'})}}]})});
const silent={warn(){}};
test('500, 502, 503, 504, 400 y 422 permiten un único intento compatible sin esquema',async()=>{
 for(const status of [500,502,503,504,400,422]){
  const calls=[];let cancelled=0;const logs=[];
  const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake-secret'},logger:{warn:(...args)=>logs.push(args)},fetchImpl:async(url,options)=>{
   calls.push({url,options,body:JSON.parse(options.body)});
   return calls.length===1?{ok:false,status,body:{cancel(){cancelled++;}}}:okCard();
  }});
  assert.equal((await ocr.extract(image)).company,'Textiles');assert.equal(calls.length,2);assert.equal(cancelled,1);
  assert.equal(calls[0].body.response_format.type,'json_schema');assert.equal(calls[1].body.response_format,undefined);
  const {response_format,...original}=calls[0].body;assert.deepEqual(calls[1].body,original);
  assert.equal(calls[0].url,calls[1].url);assert.equal(calls[0].options.signal,calls[1].options.signal);
  assert.deepEqual(logs[0].slice(0,4),['[ferias/ocr] NVIDIA HTTP',status,'formato=schema','caras=1']);assert.equal(logs.length,1);
 }
});
test('dos fallos terminan en 502 con el estado original del último intento, sin un tercero',async()=>{
 let calls=0,cancelled=0;const logs=[];
 const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake-secret'},logger:{warn:(...args)=>logs.push(args)},fetchImpl:async()=>({ok:false,status:++calls===1?500:503,body:{cancel(){cancelled++;}},text(){throw Error('no debe leer el error privado');}})});
 await assert.rejects(ocr.extract(image),e=>e.status===502&&e.code==='FERIAS_OCR_PROVEEDOR'&&e.message.includes('HTTP 503'));
 assert.equal(calls,2);assert.equal(cancelled,2);assert.equal(logs.length,2);assert.ok(!JSON.stringify(logs).includes('fake-secret'));assert.ok(!JSON.stringify(logs).includes(image.data));
});
test('no repite errores de permisos, cuota, tamaño, modelo inexistente ni estado pendiente',async()=>{
 for(const [status,code] of [[401,'FERIAS_OCR_PERMISOS'],[403,'FERIAS_OCR_PERMISOS'],[429,'FERIAS_OCR_LIMITADO'],[402,'FERIAS_OCR_CUOTA'],[413,'FERIAS_OCR_TAMANO'],[404,'FERIAS_OCR_MODELO'],[202,'FERIAS_OCR_PENDIENTE']]){
  let calls=0;const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'test'},logger:silent,fetchImpl:async()=>{calls++;return {ok:status===202,status};}});
  await assert.rejects(ocr.extract(image),e=>e.code===code);assert.equal(calls,1);
 }
});
test('respeta Retry-After del proveedor',async()=>{
 let calls=0;const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'test'},logger:silent,fetchImpl:async()=>{calls++;return {ok:false,status:503,headers:new Headers({'Retry-After':'60'})};}});
 await assert.rejects(ocr.extract(image),e=>e.message.includes('HTTP 503'));assert.equal(calls,1);
});
test('modo prompt opcional no solicita esquema y conserva validación',async()=>{
 let calls=0;const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'test',FERIAS_OCR_RESPONSE_FORMAT:'prompt'},logger:silent,fetchImpl:async(_url,options)=>{calls++;assert.equal(JSON.parse(options.body).response_format,undefined);return okCard();}});
 assert.equal((await ocr.extract(image)).email,'ana@example.com');assert.equal(calls,1);
});
test('intento compatible tampoco acepta JSON vacío ni resultados inventados fuera de campos',async()=>{
 let calls=0;const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'test'},logger:silent,fetchImpl:async()=>++calls===1?{ok:false,status:500}:{ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{content:'{"unknown":"x","email":"invalid"}'}}]})}});
 await assert.rejects(ocr.extract(image),e=>e.code==='FERIAS_OCR_SIN_DATOS');assert.equal(calls,2);
});
test('timeout durante el intento compatible se informa sin un nuevo reintento',async()=>{
 let calls=0;const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'test'},logger:silent,fetchImpl:async()=>{if(++calls===1)return {ok:false,status:500};throw Object.assign(Error('private'),{name:'TimeoutError'});}});
 await assert.rejects(ocr.extract(image),e=>e.status===504&&e.code==='FERIAS_OCR_TIMEOUT');assert.equal(calls,2);
});

const nano='nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
test('503 utiliza respaldo NVIDIA configurado sin esquema ni reasoning_effort, con las dos caras y mismo plazo',async()=>{
 const calls=[];let cancelled=0;
 const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_FALLBACK_MODEL:nano},logger:silent,fetchImpl:async(url,options)=>{
  calls.push({url,signal:options.signal,payload:JSON.parse(options.body)});
  return calls.length===1?{ok:false,status:503,body:{cancel(){cancelled++;}}}:okCard();
 }});
 assert.equal((await ocr.extract([image,image])).company,'Textiles');
 assert.equal(calls.length,2);assert.equal(cancelled,1);assert.equal(calls[1].payload.model,nano);
 assert.equal(calls[1].payload.response_format,undefined);assert.equal(calls[1].payload.reasoning_effort,undefined);
 assert.deepEqual(calls[0].payload.messages[1].content.filter(x=>x.type==='image_url'),calls[1].payload.messages[1].content.filter(x=>x.type==='image_url'));assert.match(calls[1].payload.messages[0].content,/^Read ONLY/);assert.equal(calls[1].payload.reasoning_budget,256);assert.equal(calls[0].url,calls[1].url);assert.notEqual(calls[0].signal,calls[1].signal);
});
test('modelo Nano principal usa perfil compatible aunque se solicite schema',async()=>{
 const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_MODEL:nano,FERIAS_OCR_RESPONSE_FORMAT:'schema'},logger:silent,fetchImpl:async(_,options)=>{
  const p=JSON.parse(options.body);assert.equal(p.model,nano);assert.equal(p.response_format,undefined);assert.equal(p.reasoning_effort,undefined);return okCard();
 }});
 assert.equal((await ocr.extract(image)).company,'Textiles');
});
test('respaldo no se usa en errores de permisos, Retry-After ni modelo principal idéntico',async()=>{
 for(const [status,headers,main] of [[401,undefined,undefined],[429,undefined,undefined],[503,new Headers({'Retry-After':'60'}),undefined],[503,undefined,nano]]){
  let calls=0;const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_MODEL:main,FERIAS_OCR_FALLBACK_MODEL:nano},logger:silent,fetchImpl:async()=>{calls++;return {ok:false,status,headers};}});
  await assert.rejects(ocr.extract(image));assert.equal(calls,1);
 }
});
test('respaldo no causa tercer intento y respeta modo prompt inicial',async()=>{
 let calls=0;const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_RESPONSE_FORMAT:'prompt',FERIAS_OCR_FALLBACK_MODEL:nano},logger:silent,fetchImpl:async()=>({ok:false,status:++calls===1?503:502})});
 await assert.rejects(ocr.extract(image),e=>e.message.includes('HTTP 502'));assert.equal(calls,2);
});

for(const name of ['TimeoutError','TypeError']) test('respaldo ante '+name+' del primer modelo',async()=>{
 const calls=[];
 const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_FALLBACK_MODEL:nano},logger:silent,fetchImpl:async(_,opts)=>{
  calls.push(opts);if(calls.length===1){if(name==='TypeError')throw new TypeError('private');throw Object.assign(Error('private'),{name});}return okCard();
 }});
 assert.equal((await ocr.extract(image)).company,'Textiles');assert.equal(calls.length,2);assert.notEqual(calls[0].signal,calls[1].signal);assert.equal(JSON.parse(calls[1].body).model,nano);
});
test('respaldo si el cuerpo de la primera respuesta agota el plazo',async()=>{
 let calls=0;const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_FALLBACK_MODEL:nano},logger:silent,fetchImpl:async()=>++calls===1?{ok:true,status:200,json:async()=>{throw Object.assign(Error(),{name:'TimeoutError'});}}:okCard()});
 assert.equal((await ocr.extract(image)).company,'Textiles');assert.equal(calls,2);
});
test('temporizador real reserva tiempo al respaldo y no cancela su señal',async()=>{
 const calls=[];const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_FALLBACK_MODEL:nano,FERIAS_OCR_TIMEOUT_MS:'5000'},logger:silent,fetchImpl:async(_,opts)=>{
  calls.push(opts.signal);if(calls.length===1) await new Promise((resolve,reject)=>{const keep=setTimeout(resolve,3000);opts.signal.addEventListener('abort',()=>{clearTimeout(keep);reject(opts.signal.reason);},{once:true});});return okCard();
 }});assert.equal((await ocr.extract(image)).company,'Textiles');assert.equal(calls.length,2);assert.equal(calls[0].aborted,true);assert.equal(calls[1].aborted,false);
});

test('410 identifica modelo retirado, no reintenta el mismo modelo',async()=>{
 let calls=0; const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake'},logger:silent,fetchImpl:async()=>{calls++;return {ok:false,status:410};}});
 await assert.rejects(ocr.extract(image),e=>e.code==='FERIAS_OCR_MODELO_RETIRADO'&&e.message.includes('HTTP 410'));assert.equal(calls,1);
});
test('410 del modelo principal activa otro modelo admitido',async()=>{
 const calls=[];const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_FALLBACK_MODEL:nano},logger:silent,fetchImpl:async(_,opts)=>{calls.push(JSON.parse(opts.body));return calls.length===1?{ok:false,status:410}:okCard();}});
 assert.equal((await ocr.extract(image)).company,'Textiles');assert.equal(calls.length,2);assert.equal(calls[1].model,nano);
});
test('modelo retirado se migra a Omni como respaldo, sin llamar al retirado',async()=>{
 const calls=[];const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_RESPONSE_FORMAT:'prompt',FERIAS_OCR_FALLBACK_MODEL:'nvidia/nemotron-nano-12b-v2-vl'},logger:silent,fetchImpl:async(_,opts)=>{calls.push(JSON.parse(opts.body));return {ok:false,status:503};}});
 await assert.rejects(ocr.extract(image),e=>e.message.includes('HTTP 503'));assert.equal(calls.length,2);assert.equal(calls[1].model,nano);
});
test('Omni principal puede utilizar Super VL como respaldo en modo prompt',async()=>{
 const calls=[];const superModel='nvidia/nemotron-3.5-super-vl-120b-a12b';const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_MODEL:nano,FERIAS_OCR_FALLBACK_MODEL:superModel},logger:silent,fetchImpl:async(_,opts)=>{calls.push(JSON.parse(opts.body));return calls.length===1?{ok:false,status:503}:okCard();}});
 assert.equal((await ocr.extract(image)).company,'Textiles');assert.equal(calls[0].reasoning_budget,256);assert.equal(calls[0].response_format,undefined);assert.equal(calls[1].model,superModel);assert.equal(calls[1].reasoning_budget,undefined);assert.equal(calls[1].response_format,undefined);
});


test('configuración normaliza comillas, mayúsculas y alias sin prefijo',()=>{
 const cfg=resolveFairOcrConfig({FERIAS_OCR_FALLBACK_MODEL:' "NEMOTRON-3-NANO-OMNI-30B-A3B-REASONING" ',FERIAS_OCR_RESPONSE_FORMAT:" 'prompt' "});
 assert.equal(cfg.fallback,nano);assert.equal(cfg.format,'prompt');assert.equal(cfg.invalidFallback,false);
});
test('modelo principal antiguo se migra y un respaldo idéntico no se usa',()=>{
 const cfg=resolveFairOcrConfig({FERIAS_OCR_MODEL:'nvidia/nemotron-nano-12b-v2-vl',FERIAS_OCR_FALLBACK_MODEL:nano});
 assert.equal(cfg.model,nano);assert.equal(cfg.format,'prompt');assert.equal(cfg.migratedPrimary,true);assert.equal(cfg.fallback,'');assert.equal(cfg.duplicateFallback,true);
});
test('configuración inválida bloquea la lectura sin enviar tarjeta ni imprimir valor',async()=>{
 let calls=0;const logs=[];const secret='nvapi-confidential-test';
 const ocr=createFairCardOcr({env:{NVIDIA_API_KEY:'fake',FERIAS_OCR_FALLBACK_MODEL:secret},logger:{info:(...args)=>logs.push(args),warn:(...args)=>logs.push(args)},fetchImpl:async()=>{calls++;return okCard();}});
 await assert.rejects(ocr.extract(image),e=>e.code==='FERIAS_OCR_CONFIGURACION'&&!e.message.includes(secret));assert.equal(calls,0);assert.ok(!JSON.stringify(logs).includes(secret));assert.ok(JSON.stringify(logs).includes(FAIR_OCR_VERSION));
});
test('respaldo explícitamente vacío sigue desactivado; preferencia de Ferias sobre Gastos',()=>{
 const cfg=resolveFairOcrConfig({FERIAS_OCR_MODEL:nano,NVIDIA_OCR_MODEL:'nvidia/nemotron-3.5-super-vl-120b-a12b',FERIAS_OCR_FALLBACK_MODEL:''});
 assert.equal(cfg.model,nano);assert.equal(cfg.fallback,'');assert.equal(cfg.format,'prompt');
});
