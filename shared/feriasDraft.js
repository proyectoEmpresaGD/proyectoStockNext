import { emptyFairClient, FAIR_CLIENT_FIELDS } from './feriasClientFields.js';
import { FAIR_DELIVERY_ADDRESS_MAX, sanitizeFairDeliveryChoice } from './feriasDeliveryAddresses.js';
const str=(v,max)=>typeof v==='string'||typeof v==='number'?String(v).slice(0,max):'';
const choose=(v,allowed,fallback)=>allowed.includes(v)?v:fallback;
export function sanitizeFairDraft(input={}){
  const d=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
  const client=emptyFairClient();
  for(const [key,,max] of FAIR_CLIENT_FIELDS)client[key]=str(d.client?.[key],max);
  client.notes=str(d.client?.notes,1500);
  client.representativeCode=str(d.client?.representativeCode,60);
  const origin=choose(d.origin,['FERIA','DIRECTO'],'FERIA');
  const type=origin==='DIRECTO'?'PEDIDO':choose(d.type,['CONTACTO','PEDIDO'],'CONTACTO');
  const lines=Array.isArray(d.lines)?d.lines.slice(0,25).map(line=>({
    code:str(line?.code,60),description:str(line?.description,400),quantity:str(line?.quantity,30),
    productType:str(line?.productType,12),productFamily:str(line?.productFamily,12),unit:choose(line?.unit,['m','ud'],''),agreedPrice:str(line?.agreedPrice,30),currency:choose(line?.currency,['EUR','USD','GBP'],'EUR'),
  })).filter(line=>line.code):[];
  return {origin,edition:str(d.edition,4),fair:str(d.fair,120),fairSelection:str(d.fairSelection,120),type,
    kind:choose(d.kind,['EXISTENTE','NUEVO'],'EXISTENTE'),clientCode:str(d.clientCode,50),client,lines,
    notes:str(d.notes,1500),delivery:str(d.delivery,80),deliveryAddress:str(d.deliveryAddress,FAIR_DELIVERY_ADDRESS_MAX),deliveryChoice:sanitizeFairDeliveryChoice(d.deliveryChoice,d.deliveryAddress),
    thankYou:d.thankYou!==false,language:choose(d.language,['es','en','fr','pt'],'es'),
    privacy:d.privacy===true,mobileStep:choose(d.mobileStep,['customer','order'],'customer')};
}
export function fairDraftHasContent(d){
  return Boolean(d.clientCode||d.lines?.length||d.notes||d.delivery||d.deliveryAddress||
    FAIR_CLIENT_FIELDS.some(([key])=>String(d.client?.[key]||'').trim())||d.client?.notes);
}
