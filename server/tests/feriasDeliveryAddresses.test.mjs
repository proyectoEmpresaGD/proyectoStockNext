import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as delivery from '../../shared/feriasDeliveryAddresses.js';
import {sanitizeFairDraft} from '../../shared/feriasDraft.js';
import {normalizeFairSubmission,mailHtml} from '../services/feriasRules.js';
import {createFeriasMailPolicy} from '../services/feriasMailRouting.js';

const {makeFairPrincipalAddress,mergeFairDeliveryAddresses,resolveFairDeliveryAddress,fairDeliveryAddressKey}=delivery;
const primary={company:'Cliente demo',address:'Calle Uno 1',postalCode:'28001',city:'Madrid',country:'ES'};
const history={id:'history:123456789012345678901234',source:'history',recipient:'Almacén',address:'Calle Dos 15',postalCode:'28002',city:'Madrid',country:'ES',lastUsed:'2026-12-17'};
test('principal, histórico deduplicado y selección automática',()=>{
  const principal=makeFairPrincipalAddress(primary);
  const options=mergeFairDeliveryAddresses(principal,[{...history,address:'CALLE UNO 1',postalCode:'28001'},history,{...history,address:' Calle  Dos 15 '}]);
  assert.equal(options.length,2);
  assert.equal(resolveFairDeliveryAddress('auto','',options),'Cliente demo, Calle Uno 1, 28001 Madrid, ES');
  assert.equal(resolveFairDeliveryAddress(history.id,'',options),'Almacén, Calle Dos 15, 28002 Madrid, ES');
  assert.equal(resolveFairDeliveryAddress('auto','',mergeFairDeliveryAddresses(null,[history])),options[1].formatted);
  assert.notEqual(fairDeliveryAddressKey({...history,address:'Calle Dos 1-5'}),fairDeliveryAddressKey(history));
});
test('clientes nuevos: dirección habitual explícita prevalece sobre la fiscal',()=>{
  const result=makeFairPrincipalAddress({...primary,shippingAddress:'Calle Tres 22',shippingRecipient:'Centro logístico',shippingCountry:'PT',shippingCity:'Porto'});
  assert.equal(result.formatted,'Centro logístico, Calle Tres 22, Porto, PT');
  assert.equal(makeFairPrincipalAddress({company:'Sin dirección'}),null);
});
test('dirección libre mantiene espacios y borradores antiguos no pierden la dirección',()=>{
  const typed='Otra calle ';
  assert.equal(resolveFairDeliveryAddress('manual',typed,[]),typed);
  assert.equal(resolveFairDeliveryAddress(history.id,'Dirección guardada',[]),'Dirección guardada');
  assert.equal(sanitizeFairDraft({deliveryAddress:'Dirección antigua'}).deliveryChoice,'manual');
  assert.equal(sanitizeFairDraft({deliveryAddress:'Dirección antigua',deliveryChoice:'auto'}).deliveryChoice,'auto');
  assert.equal(sanitizeFairDraft({deliveryAddress:'Dirección antigua',deliveryChoice:history.id}).deliveryChoice,history.id);
  assert.equal(sanitizeFairDraft({deliveryAddress:'x'.repeat(1200)}).deliveryAddress.length,1000);
  assert.equal(sanitizeFairDraft({}).deliveryChoice,'auto');
});
test('el servicio consulta siempre la cartera antes de acceder al histórico y devuelve opciones sin duplicar',async()=>{
  const source=readFileSync(new URL('../services/feriasService.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export function createFairService','function createFairService');
  const deps={...delivery,createHash,createFeriasMailPolicy,normalizeUserClientAccess:user=>({role:user.role}),ClienteModel:{},ProductModel:{},StockModel:{}};
  const create=new Function(...Object.keys(deps),source+'\nreturn createFairService;')(...Object.values(deps));
  let queries=0;
  const pool={query:async(sql,params)=>{
    queries++;
    assert.match(sql,/FROM albventa/);assert.match(sql,/btrim\(codclien\)=\$1/);assert.match(sql,/ORDER BY fecha DESC NULLS LAST/);
    assert.deepEqual(params,['00012']);
    return {rows:[{...history,address:primary.address,postalCode:primary.postalCode},history]};
  }};
  const clientModel={userCanAccessClient:async({targetCodclien,role})=>targetCodclien==='00012'&&role==='comercial',
    getById:async()=>({codclien:'00012',razclien:primary.company,direccion:primary.address,cp:primary.postalCode,localidad:primary.city,codpais:primary.country})};
  const service=create({pool,clientModel,mailer:{},stockReader:async()=>[],env:{}});
  await assert.rejects(service.getDeliveryAddresses('00013',{role:'comercial'}),e=>e.status===403);
  await assert.rejects(service.getDeliveryAddresses('00012',{role:'otro'}),e=>e.status===403);
  assert.equal(queries,0);
  const result=await service.getDeliveryAddresses('00012',{role:'comercial'});
  assert.equal(queries,1);assert.equal(result.length,2);
  assert.equal(result[0].id,'principal');assert.match(result[1].id,/^history:[a-f0-9]{24}$/);
  assert.equal(result[1].formatted,'Almacén, Calle Dos 15, 28002 Madrid, ES');
});
test('la dirección completa se conserva en ambos tipos de pedido',()=>{
  const address='Almacén '+ 'a'.repeat(350);
  const form={requestKey:'b6215429-fda5-4379-80ba-fc358b7136c0',type:'PEDIDO',clientKind:'NUEVO',privacyConfirmed:true,
    client:{company:'Empresa demo',contact:'Ana',email:'ana@example.com'},lines:[{code:'ARE02444',quantity:2,unit:'m'}],deliveryAddress:address};
  for(const origin of ['DIRECTO','FERIA']){
    const normalized=normalizeFairSubmission({...form,origin,fair:origin==='FERIA'?'Intergift':'',edition:origin==='FERIA'?2026:null});
    assert.equal(normalized.deliveryAddress,address);
  }
  const route=readFileSync(new URL('../routes/ferias.js',import.meta.url),'utf8');
  assert.match(route,/\/clientes\/:code\/direcciones-entrega/);
});
