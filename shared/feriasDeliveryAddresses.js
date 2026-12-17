const clean=value=>String(value??'').trim();
const normalized=value=>clean(value).normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[.,\s]+/g,' ').trim();
export const FAIR_DELIVERY_ADDRESS_MAX=1000;

export function fairDeliveryAddressKey(address={}){
  return [address.address,address.postalCode,address.city,address.country].map(normalized).join('|');
}
export function formatFairDeliveryAddress(address={}){
  return [address.recipient,address.address,[address.postalCode,address.city].map(clean).filter(Boolean).join(' '),
    address.province,address.country].map(clean).filter(Boolean).join(', ').slice(0,FAIR_DELIVERY_ADDRESS_MAX);
}
export function makeFairPrincipalAddress(client={}){
  const shipping=Boolean(clean(client.shippingAddress));
  const address={
    id:'principal',source:'principal',
    recipient:clean(shipping?client.shippingRecipient||client.company:client.company),
    address:clean(shipping?client.shippingAddress:client.address),
    postalCode:clean(shipping?client.shippingPostalCode:client.postalCode),
    city:clean(shipping?client.shippingCity:client.city),
    province:clean(shipping?client.shippingProvince:client.province),
    country:clean(shipping?client.shippingCountry:client.country),
  };
  return address.address?{...address,formatted:formatFairDeliveryAddress(address)}:null;
}
export function mergeFairDeliveryAddresses(principal,history=[]){
  const addresses=[],keys=new Set();
  for(const entry of [principal,...history]){
    if(!entry||!clean(entry.address))continue;
    const key=fairDeliveryAddressKey(entry);
    if(keys.has(key))continue;
    keys.add(key);
    addresses.push({...entry,formatted:formatFairDeliveryAddress(entry)});
  }
  return addresses;
}
export function sanitizeFairDeliveryChoice(choice,address=''){
  return choice==='auto'||choice==='manual'||/^history:[a-f0-9]{24}$/.test(choice||'')?choice:clean(address)?'manual':'auto';
}
export function resolveFairDeliveryAddress(choice,snapshot,options){
  if(choice==='manual')return String(snapshot??'');
  if(choice==='auto')return options[0]?.formatted||'';
  return options.find(option=>option.id===choice)?.formatted||clean(snapshot);
}
