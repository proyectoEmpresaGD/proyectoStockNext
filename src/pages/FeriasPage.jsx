import { getActiveLocale } from '../i18n/locale.js';
import { translatePortugueseCurrent as ptNotify } from "../i18n/translations.js";
import { usePortugueseLabel as useUiPortuguese } from "../i18n/LanguageContext.jsx";
import { useLanguage, usePortugueseLabel } from '../i18n/LanguageContext.jsx';
import React, { useEffect, useRef, useState } from 'react';
import SearchBarClients from '../components/clientes/SearchBarClients.jsx';
import { useAuthContext } from '../Auth/AuthContext.jsx';
import { FAIR_CLIENT_GROUPS, emptyFairClient, fairClientCompletion } from '../../shared/feriasClientFields.js';
import { requestFerias, downloadFeriasReport } from '../utils/feriasApi.js';
import { reconcileCardReading } from '../features/ferias/cardFields.js';
import { resizeImage, clipboardImage } from '../features/ferias/cardImages.js';
import { fairCustomerError, FAIR_MOBILE_QUERY } from '../features/ferias/mobileFlow.js';
import { newFairRequestId } from '../utils/feriasRequestId.js';
import { sanitizeFairDraft, fairDraftHasContent } from '../../shared/feriasDraft.js';
import { fairProductUnit } from '../../shared/feriasProductUnits.js';
import { FAIR_DELIVERY_ADDRESS_MAX, makeFairPrincipalAddress, resolveFairDeliveryAddress } from '../../shared/feriasDeliveryAddresses.js';
import { FiCamera, FiCheckCircle, FiClipboard, FiMail, FiPlus, FiSearch, FiTrash2, FiUsers, FiShield, FiRefreshCw, FiPackage, FiClock, FiArrowLeft, FiChevronDown } from 'react-icons/fi';

const blankClient = emptyFairClient;
const big = 'min-h-[52px] rounded-xl px-5 py-3 text-base font-semibold focus-visible:ring-4 focus-visible:ring-blue-300 transition disabled:opacity-50 disabled:cursor-not-allowed';
const field = 'min-h-[50px] w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-200';
const panel = 'rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm';
const habitualFairs=['Paris Déco Off','Intergift','Hábitat'];
const currentEdition=()=>String(new Intl.DateTimeFormat('en',{timeZone:'Europe/Madrid',year:'numeric'}).format(new Date()));
const emptyHistoryFilters={q:'',origen:'',tipo:'',estado:'',prueba:'all',feria:'',edicion:''};

function useApi(token) {
  return (path,options={})=>requestFerias({path,token,options,apiBase:import.meta.env.VITE_API_BASE_URL || ''});
}

export default function FeriasPage() {
  const {user}=useAuthContext();
  // Un cambio de cuenta desmonta la ficha y su historial, también sin recarga.
  return <FeriasSession key={String(user?.id??user?.username??"anonymous")}/>;
}

function FeriasSession() {
    const uiPt = useUiPortuguese();
  const { language: appLanguage } = useLanguage();
  const ptLabel = usePortugueseLabel();

  const {token,user}=useAuthContext();
  const api=useApi(token);
  const canDownloadReports=String(user?.role ?? '').trim().toLowerCase()==='admin';
  // Solo lectura: la identidad procede de la sesión autenticada, nunca del formulario.
  const registrarName=[user?.nombre,user?.apellido1,user?.apellido2]
    .map(value=>String(value ?? '').trim()).filter(Boolean).join(' ') || String(user?.username ?? '').trim();
  const hasAssignedRepresentative=Boolean(String(user?.codrepre ?? '').trim());
  const [compact,setCompact]=useState(()=>typeof window!=='undefined'&&window.matchMedia(FAIR_MOBILE_QUERY).matches);
  useEffect(()=>{const media=window.matchMedia(FAIR_MOBILE_QUERY);const sync=()=>setCompact(media.matches);sync();media.addEventListener('change',sync);return()=>media.removeEventListener('change',sync);},[]);
  const [keyboardOpen,setKeyboardOpen]=useState(false);
  useEffect(()=>{
    const viewport=window.visualViewport;
    if(!compact||!viewport){setKeyboardOpen(false);return;}
    const sync=()=>setKeyboardOpen(window.innerHeight-viewport.height>150);
    sync();viewport.addEventListener('resize',sync);
    return()=>viewport.removeEventListener('resize',sync);
  },[compact]);
  const [mobileStep,setMobileStep]=useState('customer');
  const [captureOpen,setCaptureOpen]=useState(false);
  const mobileHeading=useRef(null);
  const focusStep=useRef(false);
  const [type,setType]=useState('CONTACTO');
  const [origin,setOrigin]=useState('FERIA');
  const [edition,setEdition]=useState(currentEdition);
  const [kind,setKind]=useState(()=>compact?'EXISTENTE':'NUEVO');
  const mobileOrder=compact&&type==='PEDIDO'&&mobileStep==='order';
  const [fair,setFair]=useState('');
  const [fairSelection,setFairSelection]=useState('');
  const submitLock=useRef(false);
  const [client,setClient]=useState(blankClient);
  const completion = fairClientCompletion(client);
  const [clientCode,setClientCode]=useState('');
  const mobileClientPending=compact&&kind==='EXISTENTE'&&!clientCode;
  const [clientQuery,setClientQuery]=useState('');
  const [clientOptions,setClientOptions]=useState([]);
  const [productQuery,setProductQuery]=useState('');
  const [productOptions,setProductOptions]=useState([]);
  const [productSearchState,setProductSearchState]=useState('idle');
  const productSearchVersion=useRef(0);
  const [lines,setLines]=useState([]);
  const productInput=useRef(null);
  const quantityInputs=useRef(new Map());
  const [focusQuantity,setFocusQuantity]=useState(null);
  const [productNotice,setProductNotice]=useState('');
  useEffect(()=>{if(focusQuantity){const input=quantityInputs.current.get(focusQuantity);input?.focus();input?.select();setFocusQuantity(null);}},[focusQuantity,lines]);
  const validQuantity=line=>{const n=Number(String(line.quantity).replace(',','.'));return ['m','ud'].includes(line.unit)&&Number.isFinite(n)&&n>0&&n<=100000&&(line.unit!=='ud'||Number.isInteger(n));};
  const quantitiesReady=lines.length>0&&lines.every(validQuantity);
  const [notes,setNotes]=useState('');
  const [delivery,setDelivery]=useState('');
  const [deliveryAddress,setDeliveryAddress]=useState('');
  const [deliveryChoice,setDeliveryChoice]=useState('auto');
  const [deliveryHistory,setDeliveryHistory]=useState({code:'',status:'idle',addresses:[]});
  const [deliveryRetry,setDeliveryRetry]=useState(0);
  const [thankYou,setThankYou]=useState(true);
  const validClientEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(client.email||'').trim());
  const sendThankYou=thankYou&&validClientEmail;
  const [language,setLanguage]=useState('es');
  const [privacy,setPrivacy]=useState(false);
  const cardBusy=useRef(false);
  const cardVersion=useRef(0);
  const cardRequest=useRef(null);
  const previousAuto=useRef({});
  const [ocrConfigured,setOcrConfigured]=useState(null);
  const [mailTestRecipient,setMailTestRecipient]=useState(null);
  const [ocrNotice,setOcrNotice]=useState(null);
  const captureToggle=useRef(null);
  useEffect(()=>{if(compact&&!captureOpen&&ocrNotice&&!ocrNotice.error)captureToggle.current?.focus({preventScroll:true});},[compact,captureOpen,ocrNotice]);
  const [cardPhotos,setCardPhotos]=useState([null,null]);
  const clearCard=()=>{setCardPhotos([null,null]);setOcrNotice(null);cardVersion.current++;cardRequest.current?.abort();previousAuto.current={};setCaptureOpen(false);};
  const [checking,setChecking]=useState(false);
  const [working,setWorking]=useState(false);
  useEffect(()=>()=>{cardVersion.current++;cardRequest.current?.abort();},[]);
  const [workLabel,setWorkLabel]=useState('');
  const [recentStatus,setRecentStatus]=useState('idle');
  const availabilityVersion=useRef(0);
  const [availability,setAvailability]=useState(null);
  const [stockError,setStockError]=useState('');
  const stockRequest=useRef(null);
  const invalidateAvailability=()=>{availabilityVersion.current+=1;setAvailability(null);stockRequest.current?.abort();stockRequest.current=null;setChecking(false);setStockError('');};
  useEffect(()=>{setAvailability(null);setStockError('');setChecking(false);return()=>{availabilityVersion.current++;stockRequest.current?.abort();stockRequest.current=null;};},[token]);
  const [message,setMessage]=useState('');
  const [receipt,setReceipt]=useState(null);
  const receiptHeading=useRef(null);
  useEffect(()=>{if(compact&&!receipt&&focusStep.current){focusStep.current=false;mobileHeading.current?.focus({preventScroll:true});mobileHeading.current?.scrollIntoView({block:'start'});}},[compact,mobileOrder,receipt]);
  useEffect(()=>{if(compact&&receipt){receiptHeading.current?.focus({preventScroll:true});receiptHeading.current?.scrollIntoView({block:'start'});}},[compact,receipt]);
  const [recent,setRecent]=useState([]);
  const [historyFilters,setHistoryFilters]=useState(emptyHistoryFilters);
  const [historyApplied,setHistoryApplied]=useState(emptyHistoryFilters);
  const [historyPage,setHistoryPage]=useState(1);
  const [historyTotal,setHistoryTotal]=useState(0);
  const [historyDetails,setHistoryDetails]=useState({});
  const [detailLoading,setDetailLoading]=useState(null);
  const [recentOpen,setRecentOpen]=useState(false);
  const [reportsOpen,setReportsOpen]=useState(false);
  const [fairChoices,setFairChoices]=useState([]);
  const [reportRepresentatives,setReportRepresentatives]=useState([]);
  const [reportFair,setReportFair]=useState('');
  const [reportRepresentative,setReportRepresentative]=useState('');
  const [reportLoading,setReportLoading]=useState(false);
  const [reportMessage,setReportMessage]=useState('');
  const [erpFields,setErpFields]=useState({});
  const [closing,setClosing]=useState(null);
  const requestKey=useRef(null);
  if (requestKey.current === null) requestKey.current = newFairRequestId();
  const [draftReady,setDraftReady]=useState(false);
  const [draftStatus,setDraftStatus]=useState('');
  const [uncertain,setUncertain]=useState(false);
  const draftQueue=useRef(Promise.resolve());
  const draftVersion=useRef(0);
  const draftTouched=useRef(false);
  const principalDelivery=makeFairPrincipalAddress(client);
  const deliveryScoped=kind==='EXISTENTE'&&clientCode&&deliveryHistory.code===clientCode;
  const deliveryOptions=deliveryScoped&&deliveryHistory.status==='success'?deliveryHistory.addresses:principalDelivery?[principalDelivery]:[];
  const autoDelivery=deliveryOptions[0];
  const missingDelivery=deliveryChoice!=='auto'&&deliveryChoice!=='manual'&&!deliveryOptions.some(option=>option.id===deliveryChoice);
  const effectiveDeliveryAddress=type==='PEDIDO'?resolveFairDeliveryAddress(deliveryChoice,deliveryAddress,deliveryOptions):'';
  const deliveryStatus=kind==='EXISTENTE'&&clientCode?(deliveryScoped?deliveryHistory.status:'loading'):'idle';
  const draftSnapshot=JSON.stringify(sanitizeFairDraft({origin,edition,fair,fairSelection,type,kind,clientCode,client,lines,notes,delivery,deliveryChoice,deliveryAddress:effectiveDeliveryAddress,thankYou,language,privacy,mobileStep}));
  useEffect(()=>{
    if(!draftReady||!token||type!=='PEDIDO'||kind!=='EXISTENTE'||!clientCode)return;
    const controller=new AbortController();
    setDeliveryHistory({code:clientCode,status:'loading',addresses:[]});
    api(`/clientes/${encodeURIComponent(clientCode)}/direcciones-entrega`,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])})
      .then(data=>{
        if(!Array.isArray(data.addresses))throw new Error('Direcciones no disponibles');
        if(!controller.signal.aborted)setDeliveryHistory({code:clientCode,status:'success',addresses:data.addresses});
      }).catch(()=>{if(!controller.signal.aborted)setDeliveryHistory({code:clientCode,status:'error',addresses:[]});});
    return()=>controller.abort();
  },[draftReady,token,clientCode,kind,type,deliveryRetry]);
  const chooseDelivery=choice=>{
    setDeliveryChoice(choice);
    setDeliveryAddress(choice==='auto'||choice==='manual'?'':deliveryOptions.find(option=>option.id===choice)?.formatted||deliveryAddress);
  };
  useEffect(()=>{
    if(!token||!user)return;
    const controller=new AbortController();
    setDraftReady(false);
    api('/borrador',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])}).then(response=>{
      if(controller.signal.aborted)return;
      const saved=response.draft;
      if(saved?.request_key&&saved.datos){
        const d=sanitizeFairDraft(saved.datos);
        draftTouched.current=true;
        requestKey.current=saved.request_key;setOrigin(d.origin);setEdition(d.edition||currentEdition());setFair(d.fair);setFairSelection(d.fairSelection);
        setType(d.type);setKind(d.kind);setClient(d.client);setClientCode(d.clientCode);
        setClientQuery(d.clientCode?`${d.client.company} (${d.clientCode})`:'');
        setLines(d.lines);setNotes(d.notes);setDelivery(d.delivery);setDeliveryAddress(d.deliveryAddress);setDeliveryChoice(d.deliveryChoice);
        setThankYou(d.thankYou);setLanguage(d.language);setPrivacy(d.privacy);setMobileStep(d.mobileStep);
        setDraftStatus('Borrador recuperado.');
        if(saved.unitCorrections?.length)setProductNotice(ptLabel('Se ha corregido la unidad de algunos artículos. Vuelve a indicar su cantidad y precio acordado.'));
      }
    }).catch(()=>{if(!controller.signal.aborted)setDraftStatus('No se pudo recuperar el borrador. Puedes continuar.');})
      .finally(()=>{if(!controller.signal.aborted)setDraftReady(true);});
    return()=>controller.abort();
  },[user?.id??user?.username,Boolean(token)]);
  const queueDraft=(key,snapshot)=>{
    const version=++draftVersion.current;
    setDraftStatus('Guardando borrador.');
    const task=draftQueue.current.catch(()=>{}).then(()=>api('/borrador',{method:'PUT',signal:AbortSignal.timeout(15000),body:JSON.stringify({requestKey:key,draft:JSON.parse(snapshot)})}));
    draftQueue.current=task;
    task.then(result=>{if(version===draftVersion.current&&key===requestKey.current)setDraftStatus(result.saved?'Borrador guardado.':'Solicitud ya registrada.');})
      .catch(()=>{if(version===draftVersion.current&&key===requestKey.current)setDraftStatus('No se pudo guardar el borrador. Reintenta antes de cerrar.');});
    return task;
  };
  useEffect(()=>{
    if(!draftReady||!token||working||receipt)return;
      const hasContent=fairDraftHasContent(JSON.parse(draftSnapshot));
      if(!hasContent&&!draftTouched.current)return;
      draftTouched.current=true;
    const key=requestKey.current;
    const timer=setTimeout(()=>queueDraft(key,draftSnapshot),700);
    return ()=>clearTimeout(timer);
  },[draftReady,token,working,receipt,draftSnapshot]);
  const messageRef=useRef(null);
  const [statusRetry,setStatusRetry]=useState(0);
  useEffect(()=>{const controller=new AbortController();api('/estado',{signal:controller.signal}).then(data=>{if(controller.signal.aborted)return;setOcrConfigured(data.ocrConfigured===true);setMailTestRecipient(data.mailTestMode ? data.mailTestRecipient : null);}).catch(()=>{if(!controller.signal.aborted)setOcrConfigured('error');});return()=>controller.abort();},[token,statusRetry]);
  const loadFairClientSuggestions=async(value,{signal})=>{
    const data=await api(`/clientes?q=${encodeURIComponent(value.trim())}`,{signal});
    if(!Array.isArray(data.clients))throw new Error('Respuesta de clientes inválida.');
    return data.clients.map(item=>({fairClient:item,codclien:item.code,razclien:item.company}));
  };
  useEffect(()=>{
    if(type!=='PEDIDO'||productQuery.trim().length<2){setProductOptions([]);setProductSearchState('idle');return;}
    setProductSearchState('loading');
    const version=productSearchVersion.current;
    const controller=new AbortController();
    const t=setTimeout(()=>api(`/articulos?q=${encodeURIComponent(productQuery.trim())}`,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted&&version===productSearchVersion.current){if(!Array.isArray(data.products))throw new Error('Respuesta de artículos inválida.');setProductOptions(data.products);setProductSearchState('success');}}).catch(e=>{if(!controller.signal.aborted&&version===productSearchVersion.current){setProductOptions([]);setProductSearchState('error');}}),180);
    return()=>{clearTimeout(t);controller.abort();};
  },[productQuery,type,token]);
  const warn=(value)=>{setMessage(value);};
  useEffect(()=>{if(message){messageRef.current?.scrollIntoView({block:'nearest'});}},[message]);
  const goToCustomer=()=>{focusStep.current=true;setMobileStep('customer');setMessage('');};
  const customerError=()=>fairCustomerError({registrarName,hasAssignedRepresentative,origin,edition,fair,kind,clientCode,client,validClientEmail,privacy});
  const startMobileOrder=()=>{if(working||cardBusy.current)return;const error=customerError();if(error)return warn(error);setMessage('');setRecentOpen(false);setReportsOpen(false);setType('PEDIDO');focusStep.current=true;setMobileStep('order');};
  const clearOrder=()=>{productSearchVersion.current++;setLines([]);setProductQuery('');setProductOptions([]);setProductNotice('');setDelivery('');setDeliveryAddress('');setDeliveryChoice('auto');setNotes('');invalidateAvailability();};
  const confirmCustomerChange=()=>!(lines.length||notes.trim()||delivery.trim()||deliveryAddress.trim())||window.confirm(ptNotify('¿Cambiar cliente y descartar los artículos, la entrega y las observaciones de esta solicitud?'));
  const cancelMobileOrder=()=>{if(working||cardBusy.current)return;if(lines.length&&!window.confirm(ptNotify('¿Descartar los artículos de esta solicitud y registrar solo el contacto?')))return;clearOrder();setType(origin==='DIRECTO'?'PEDIDO':'CONTACTO');setMobileStep('customer');setMessage('');};
  const selectClientKind=(next,{openCapture=false}={})=>{
    if(working||cardBusy.current)return;
    if(kind===next){if(openCapture)setCaptureOpen(true);return;}
    if(!confirmCustomerChange())return;
    clearOrder();clearCard();setPrivacy(false);setKind(next);setClientOptions([]);setClient(blankClient());setClientCode('');setClientQuery('');setThankYou(true);setLanguage('es');setMessage('');
    if(openCapture)setCaptureOpen(true);
  };
  const updateClient=(key,value)=>{delete previousAuto.current[key];setClient(old=>({...old,[key]:value}));};
  const reset=()=>{setMobileStep('customer');if(compact){focusStep.current=true;setKind('EXISTENTE');}setType(origin==='DIRECTO'?'PEDIDO':'CONTACTO');productSearchVersion.current++;clearCard();requestKey.current=newFairRequestId();setClient(blankClient());setClientCode('');setClientQuery('');setClientOptions([]);setProductQuery('');setProductOptions([]);setLines([]);setProductNotice('');
    draftVersion.current++;draftTouched.current=false;setDraftStatus('');setUncertain(false);invalidateAvailability();setMessage('');setReceipt(null);setNotes('');setDelivery('');setDeliveryAddress('');setDeliveryChoice('auto');setDeliveryHistory({code:'',status:'idle',addresses:[]});setPrivacy(false);setThankYou(true);setLanguage('es');};
  const discardDraft=async()=>{
    if(!window.confirm(ptNotify('¿Descartar el borrador y empezar otra solicitud?')))return;
    const key=requestKey.current;
    draftVersion.current++;
    setWorking(true);
    draftQueue.current=draftQueue.current.catch(()=>{}).then(()=>api(`/borrador/${key}`,{method:'DELETE',signal:AbortSignal.timeout(15000)}));
    try{await draftQueue.current;reset();}catch{warn('No se pudo eliminar el borrador del servidor.');}finally{setWorking(false);}
  };
  const chooseOrigin=next=>{if(working||next===origin)return;setOrigin(next);if(next==='DIRECTO')setType('PEDIDO');setMobileStep('customer');setMessage('');};
  const chooseExisting=(item)=>{if(item.code!==clientCode){if(!confirmCustomerChange())return;clearOrder();}setClientCode(item.code);setClient({...blankClient(),...item});setClientQuery(`${item.company} (${item.code})`);setClientOptions([]);setThankYou(true);invalidateAvailability();};
  const addProduct=(p)=>{
    const existing=lines.some(line=>line.code===p.code);
    if(!existing&&lines.length>=25){setProductNotice('Máximo de 25 artículos por solicitud.');return;}
    invalidateAvailability();
    productSearchVersion.current++;
    setLines(old=>old.some(line=>line.code===p.code)?old:[...old,{code:p.code,description:p.description,productType:p.productType||'',productFamily:p.productFamily||'',quantity:'',unit:fairProductUnit(p.productType,p.description,p.productFamily),agreedPrice:'',currency:'EUR'}]);
    setProductQuery('');setProductOptions([]);setProductSearchState('idle');setFocusQuantity(p.code);
    setProductNotice(existing?'Artículo ya añadido. Ajusta su cantidad.':`${p.code} añadido. Indica la cantidad.`);
  };
  const changeLine=(code,key,value)=>{setLines(old=>old.map(l=>l.code===code&&!(key==='unit'&&fairProductUnit(l.productType,l.description,l.productFamily))?{...l,[key]:value}:l));if(key==='quantity'||key==='unit')invalidateAvailability();};
  const build=()=>({requestKey:requestKey.current,type,origin,fair:origin==='DIRECTO'?'':fair,edition:origin==='DIRECTO'?null:Number(edition),clientKind:kind,clientCode,
    client,thankYou:sendThankYou,language,privacyConfirmed:privacy,lines:lines.map(l=>({...l,quantity:Number(String(l.quantity).replace(',','.'))})),observations:notes,requestedDelivery:delivery,deliveryAddress:effectiveDeliveryAddress});
  const check=async()=>{
    if(stockRequest.current||!quantitiesReady||working)return;
    const version=availabilityVersion.current;
    const controller=new AbortController();stockRequest.current=controller;
    setChecking(true);setStockError('');setAvailability(null);
    try{const result=await api('/disponibilidad',{method:'POST',signal:controller.signal,body:JSON.stringify({lines:build().lines})});
      if(!Array.isArray(result?.items))throw new Error('Respuesta de existencias inválida.');
      if(version!==availabilityVersion.current||controller.signal.aborted)return;
      setAvailability(result);
    }catch(e){if(version===availabilityVersion.current&&!controller.signal.aborted)setStockError('No se pudo consultar el stock. Puedes reintentar o enviar igualmente.');}
    finally{if(stockRequest.current===controller){stockRequest.current=null;setChecking(false);}}
  };
  const captureFile=async(file,side)=>{
    if(!file||working||cardBusy.current)return;
    cardBusy.current=true;
    const version=cardVersion.current;
    setWorking(true);setWorkLabel('Preparando imagen…');setOcrNotice(null);
    try {
      const image=await resizeImage(file);
      if(version===cardVersion.current)setCardPhotos(old=>old.map((photo,index)=>index===side?image:photo));
    }catch(err){if(version===cardVersion.current)setOcrNotice({error:true,text:err.message});}finally{cardBusy.current=false;if(version===cardVersion.current)setWorking(false);}
  };
  const captureCard=(e,side)=>{const file=e.target.files?.[0];e.target.value='';void captureFile(file,side);};
  const pasteCard=(e,side)=>{
    e.preventDefault();
    if(working)return;
    const file=clipboardImage(e.clipboardData);
    if(!file){setOcrNotice({error:true,text:'No hay una imagen en el portapapeles. Copia una foto o una captura de pantalla y vuelve a pegarla.'});return;}
    void captureFile(file,side);
  };
  const readCard=async()=>{
    if(working||cardBusy.current||!cardPhotos.some(Boolean))return;
    cardBusy.current=true;
    const version=cardVersion.current;
    const controller=new AbortController();cardRequest.current=controller;
    const timer=setTimeout(()=>controller.abort(new DOMException('Tiempo agotado','TimeoutError')),42000);
    setWorking(true);setWorkLabel('Leyendo tarjeta…');setOcrNotice(null);
    try {
      const images=cardPhotos.filter(Boolean);
      // The informed, explicit button action authorizes this one external reading.
      const data=await api('/tarjeta/leer',{method:'POST',body:JSON.stringify({...((images.length===1)?{image:images[0]}:{images}),allowExternalOcr:true}),signal:controller.signal});
      if(version!==cardVersion.current)return;
      if(controller.signal.aborted)throw new Error('La lectura ha tardado demasiado. Puedes volver a intentarlo.');
      const count=Object.values(data?.fields||{}).filter(v=>typeof v==='string'&&v.trim()).length;
      if(!count)throw new Error('No se han identificado datos legibles en la tarjeta. Prueba con otra foto.');
      // Inputs are locked during reading, so the snapshot cannot overwrite a concurrent edit.
      const result=reconcileCardReading(client,data.fields,previousAuto.current);
      previousAuto.current=result.auto;setClient(result.client);
      setCaptureOpen(false);
      setOcrNotice({error:false,text:`${images.length===2?'Ambas caras leídas':'Tarjeta leída'}: ${count} datos reconocidos. Comprueba los campos; los datos introducidos manualmente se conservan.`});
    }catch(err){if(version===cardVersion.current)setOcrNotice({error:true,text:err.message});}
    finally{clearTimeout(timer);cardBusy.current=false;if(cardRequest.current===controller)cardRequest.current=null;if(version===cardVersion.current)setWorking(false);}
  };
  const loadReports=async()=>{
    if(!canDownloadReports)return;
    setReportsOpen(true);setReportMessage('');setReportLoading(true);
    try {
      const [fairs,reps]=await Promise.all([api('/ferias'),api('/informes/representantes')]);
      setFairChoices(fairs.fairs||[]);setReportRepresentatives(reps.representatives||[]);
      setReportFair(previous=> previous || (fairs.fairs?.[0]?JSON.stringify([fairs.fairs[0].name,fairs.fairs[0].edition]):''));
      setReportRepresentative(previous=>previous || (reps.representatives?.length===1?reps.representatives[0].code:''));
    } catch(e){setReportMessage(e.message);} finally{setReportLoading(false);}
  };
  const exportReport=async()=>{
    if(!canDownloadReports)return;
    if(!reportFair || !reportRepresentative) return setReportMessage('Selecciona una feria y un representante.');
    setReportLoading(true);setReportMessage('');
    try {const [name,year]=JSON.parse(reportFair);await downloadFeriasReport({fair:name,edition:year,representative:reportRepresentative,token,language:appLanguage,
      apiBase:import.meta.env.VITE_API_BASE_URL || ''});
      setReportMessage('Informe generado. Revisa la carpeta Descargas de la tablet o del ordenador.');
    }catch(e){setReportMessage(e.message);}finally{setReportLoading(false);}
  };
  const loadRecent=async(page=1,filters=historyApplied)=>{
    if(typeof page!=='number')page=1;
    setRecentOpen(true);setRecentStatus('loading');
    try {const params=new URLSearchParams({...filters,page:String(page)});if(filters.origen==='DIRECTO'){params.delete('feria');params.delete('edicion');}const data=await api(`/solicitudes?${params}`);setRecent(data.requests||[]);setHistoryApplied(filters);setHistoryPage(data.page||1);setHistoryTotal(data.total??data.requests?.length??0);setRecentStatus('success');}
    catch(e){setRecentStatus('error');warn(e.message);}
  };
  const sendPending=async(id)=>{
    if(!window.confirm(ptNotify('¿Enviar ÚNICAMENTE correos que nunca se empezaron a enviar? Los estados inciertos requieren revisión manual.'))) return;
    try {await api(`/solicitudes/${id}/enviar-pendientes`,{method:'POST',body:'{}'});setHistoryDetails(old=>({...old,[id]:null}));await loadRecent(historyPage);}
    catch(e){warn(e.message);}
  };
  const closeOrder=async(id)=>{
    const {reference:erpRef='',verified:verifiedStock=false}=erpFields[id]||{};
    if(!erpRef.trim() || !verifiedStock) return warn('Indica la referencia y confirma la actualización del stock en el ERP.');
    if(!window.confirm(ptNotify('¿Este pedido está registrado en CDI y el saldo sincronizado? No se enviarán más correos.')))return;
    setClosing(id);
    try{await api(`/solicitudes/${id}/registrar-erp`,{method:'POST',body:JSON.stringify({erpReference:erpRef,stockSyncConfirmed:true})});setErpFields(old=>({...old,[id]:{reference:'',verified:false}}));setHistoryDetails(old=>({...old,[id]:null}));await loadRecent(historyPage);}
    catch(e){warn(e.message);}finally{setClosing(null);}
  };
  const toggleDetail=async(id)=>{
    if(historyDetails[id]){setHistoryDetails(old=>({...old,[id]:null}));return;}
    setDetailLoading(id);
    try{const item=await api(`/solicitudes/${id}`);setHistoryDetails(old=>({...old,[id]:item}));}
    catch(e){warn(e.message);}finally{setDetailLoading(null);}
  };
  const reviewMail=async(id)=>{
    if(!window.confirm(ptNotify('¿Has revisado el envío incierto? Se marcará para revisión, sin reenviar el correo.')))return;
    try{const item=await api(`/solicitudes/${id}/revisar-envio`,{method:'POST',body:JSON.stringify({confirmed:true})});setHistoryDetails(old=>({...old,[id]:item}));await loadRecent(historyPage);}
    catch(e){warn(e.message);}
  };
  const recoverSubmission=async()=>{
    try{const status=await api(`/solicitudes/clave/${requestKey.current}`);setReceipt({...status,message:'Solicitud recuperada del servidor.'});setUncertain(false);return true;}
    catch(e){if(e.status===404){setUncertain(false);warn('Todavía no consta una solicitud guardada. Puedes volver a enviarla con la misma referencia.');}else warn(e.message);return false;}
  };
  const submit=async()=>{
    if(working||cardBusy.current||receipt||submitLock.current||!draftReady||uncertain)return;
    const error=customerError();
    if(error){if(mobileOrder){focusStep.current=true;setMobileStep('customer');}return warn(error);}
    if(type==='PEDIDO'&&!quantitiesReady)return warn('Añade artículos con cantidades válidas (unidades enteras y máximo 100.000).');
    if(type==='PEDIDO'&&deliveryChoice==='manual'&&!effectiveDeliveryAddress.trim())return warn('Introduce la dirección de entrega o selecciona una dirección del cliente.');
    if(type==='PEDIDO'&&deliveryChoice==='auto'&&!autoDelivery&&deliveryStatus==='loading')return warn('Espera a que se carguen las direcciones o escribe otra manualmente.');
    submitLock.current=true;
    invalidateAvailability();
    setWorking(true);setWorkLabel('Guardando y enviando…');setMessage('');
    try {const response=await api('/solicitudes',{method:'POST',body:JSON.stringify(build())});setReceipt(response);setFair(fair.trim());setUncertain(false);
    }catch(e){if(!e.status||e.status>=500||e.code==='FERIAS_REQUEST_CHANGED'){setUncertain(true);warn(`${e.message} Comprueba si la solicitud ya está guardada antes de volver a enviarla.`);}else warn(e.message);}
    finally{submitLock.current=false;setWorking(false);}
  };
  return <div className="cjm-phase5c-ferias fair-mobile-redesign mx-auto max-w-5xl space-y-5 p-4 pb-32 text-slate-900 sm:p-6" data-mobile-step={receipt?'receipt':mobileOrder?'order':'customer'} data-keyboard-open={keyboardOpen?'true':'false'} data-client-pending={mobileClientPending?'true':'false'}>
    {compact&&<header className="fair-mobile-header"><div><p className="fair-mobile-eyebrow">Stock+ · CJM Group</p><h1>{ptLabel("Ferias")}</h1></div><div className="fair-mobile-tools"><button type="button" aria-label={ptLabel("Historial de solicitudes")} aria-expanded={recentOpen} disabled={working||recentStatus==='loading'} onClick={()=>recentOpen?setRecentOpen(false):loadRecent()}><FiClock aria-hidden="true"/><span>{ptLabel("Historial")}</span></button>{canDownloadReports&&<button type="button" aria-label={ptLabel("Informes de feria")} aria-expanded={reportsOpen} disabled={working||reportLoading} onClick={()=>reportsOpen?setReportsOpen(false):loadReports()}><FiUsers aria-hidden="true"/><span>{ptLabel("Informes")}</span></button>}</div></header>}
    <header className="fair-desktop-header overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-7">
        <img src="/logos/CJM%20marca%20negro.png" alt={ptLabel("Logotipo CJM")} className="h-14 w-28 object-contain object-left" />
        <div className="text-right"><p className="text-xs font-bold tracking-[.22em] text-slate-500">CJM GROUP</p><p className="mt-1 text-sm text-slate-600">{ptLabel("Ferias · Área comercial")}</p></div>
      </div>
      <div className="space-y-3 px-5 py-6 sm:px-7">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-slate-500">{ptLabel("Contactos y pedidos")}</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{ptLabel("Registrar contacto o pedido")}</h1>
        <p className="max-w-2xl text-base leading-relaxed text-slate-600">{ptLabel("Recoge sus datos, prepara una solicitud de pedido y deja a Administración la gestión en el ERP. Nada se registra en CDI automáticamente.")}</p>
        <div className="flex flex-wrap gap-2 pt-1 text-sm text-slate-700"><span className="rounded-full bg-slate-100 px-3 py-2">{ptLabel("1. Feria y gestión")}</span><span className="rounded-full bg-slate-100 px-3 py-2">2. Cliente</span><span className="rounded-full bg-slate-100 px-3 py-2">3. {type==='PEDIDO'?ptLabel("Artículos"):ptLabel("Revisar y enviar")}</span>{type==='PEDIDO'&&<span className="rounded-full bg-slate-100 px-3 py-2">{ptLabel("4. Revisar y enviar")}</span>}</div>
      </div>
    </header>
    {mailTestRecipient&&<div role="status" className="fair-test-notice rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-base font-semibold text-amber-950">
      {compact?<>{ptLabel("Modo prueba · Solo ")}<strong>{mailTestRecipient}</strong>{ptLabel(" recibirá correos.")}</>:<>{ptLabel("Modo prueba de correos activado: todas las notificaciones y agradecimientos se enviarán únicamente a ")}<strong>{mailTestRecipient}</strong>{ptLabel(". Ningún cliente recibirá correos de esta prueba.")}</>}
    </div>}
    {canDownloadReports && (!compact||reportsOpen) && <section className={`${panel} space-y-3 fair-mobile-history`}>
      <button type="button" onClick={loadReports} className={`${big} fair-desktop-copy w-full border-2 border-blue-200 bg-blue-50 text-left text-blue-900`}>
        <FiUsers className="mr-2 inline"/>{ptLabel(" Visitantes por representante · Informe de feria")}</button>
      {reportsOpen && <div className="space-y-4 rounded-xl bg-slate-50 p-4">
        <h2 className="text-xl font-bold">{ptLabel("Informes de asistencia y pedidos")}</h2>
        <p className="text-sm text-slate-600">{ptLabel("Cada Excel compara la cartera activa de un representante con los clientes que se registraron en la feria. Los pedidos son solicitudes; no equivalen necesariamente a pedidos confirmados en CDI.")}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="font-semibold">{ptLabel("Feria")}<select className={`${field} mt-2`} value={reportFair} onChange={e=>setReportFair(e.target.value)}>
              <option value="">{ptLabel("Elegir feria")}</option>{fairChoices.map(f=><option key={JSON.stringify([f.name,f.edition])} value={JSON.stringify([f.name,f.edition])}>{f.name} · {f.edition}</option>)}
            </select>
          </label>
          <label className="font-semibold">Representante
            <select className={`${field} mt-2`} value={reportRepresentative} onChange={e=>setReportRepresentative(e.target.value)}>
              <option value="">{ptLabel("Elegir representante")}</option>{reportRepresentatives.map(r=><option key={r.code} value={r.code}>{r.name || `Comercial ${r.code}`} · {r.clients}{ptLabel(" clientes activos")}</option>)}
            </select>
          </label>
        </div>
        <button type="button" disabled={reportLoading || !reportFair || !reportRepresentative} onClick={exportReport} className={`${big} w-full bg-blue-700 text-white`}>
          {reportLoading?ptLabel("Preparando…"):ptLabel("Descargar Excel de este representante")}
        </button>
        <p className="text-sm text-slate-600">{ptLabel("Incluye hojas de resumen, cartera (visitó / no visitó / solicitó pedido), nuevos contactos y solicitudes de pedido. Descarga uno por representante para enviárselo sin mezclar carteras.")}</p>
        {reportMessage&&<p role="status" className="rounded-xl bg-white p-3 text-sm font-semibold">{ptLabel(reportMessage)}</p>}
      </div>}
    </section>}
    {(!compact||recentOpen)&&<section className={`${panel} space-y-3 fair-mobile-history`}>
      <button aria-expanded={recentOpen} disabled={recentStatus==='loading'} onClick={loadRecent} className={`${big} fair-history-refresh w-full border border-slate-300 bg-slate-50 text-left`}>
        <FiClipboard className="mr-2 inline"/> {compact?ptLabel("Actualizar historial"):ptLabel("Mis solicitudes recientes / seguimiento")}
      </button>
      {recentOpen&&<div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="font-semibold">{ptLabel("Buscar cliente")}<input className={field} value={historyFilters.q} onChange={e=>setHistoryFilters(old=>({...old,q:e.target.value}))}/></label>
          <label className="font-semibold">{ptLabel("Origen")}<select className={field} value={historyFilters.origen} onChange={e=>setHistoryFilters(old=>({...old,origen:e.target.value}))}><option value="">{ptLabel("Todos")}</option><option value="FERIA">{ptLabel("Feria")}</option><option value="DIRECTO">{ptLabel("Pedido directo")}</option></select></label>
          <label className="font-semibold">{ptLabel("Tipo")}<select className={field} value={historyFilters.tipo} onChange={e=>setHistoryFilters(old=>({...old,tipo:e.target.value}))}><option value="">{ptLabel("Todos")}</option><option value="CONTACTO">{ptLabel("Contacto")}</option><option value="PEDIDO">{ptLabel("Pedido")}</option></select></label>
          <label className="font-semibold">{ptLabel("Estado")}<select className={field} value={historyFilters.estado} onChange={e=>setHistoryFilters(old=>({...old,estado:e.target.value}))}><option value="">{ptLabel("Todos")}</option><option value="PENDIENTE_EMAIL">{ptLabel("Correo pendiente")}</option><option value="REVISAR_EMAIL">{ptLabel("Pendiente de revisión")}</option><option value="NOTIFICADA">{ptLabel("Correos enviados")}</option><option value="REGISTRADA_ERP">{ptLabel("Registrada en ERP")}</option></select></label>
          <label className="font-semibold">{ptLabel("Feria")}<input className={field} value={historyFilters.feria} onChange={e=>setHistoryFilters(old=>({...old,feria:e.target.value}))} disabled={historyFilters.origen==='DIRECTO'}/></label>
          <label className="font-semibold">{ptLabel("Edición (año)")}<input type="number" min="1900" max="2200" className={field} value={historyFilters.edicion} onChange={e=>setHistoryFilters(old=>({...old,edicion:e.target.value}))} disabled={historyFilters.origen==='DIRECTO'}/></label>
          <label className="font-semibold">{ptLabel("Registros de prueba")}<select className={field} value={historyFilters.prueba} onChange={e=>setHistoryFilters(old=>({...old,prueba:e.target.value}))}><option value="all">{ptLabel("Todos")}</option><option value="false">{ptLabel("Solo reales")}</option><option value="true">{ptLabel("Solo pruebas")}</option></select></label>
          <button type="button" className={`${big} bg-blue-700 text-white self-end`} onClick={()=>loadRecent(1,historyFilters)} disabled={recentStatus==='loading'}>{ptLabel("Aplicar filtros")}</button>
        </div>
        {recentStatus==='loading'&&<p role="status">{ptLabel("Cargando solicitudes…")}</p>}
        {recentStatus==='error'&&<p role="alert">{ptLabel("No se han podido consultar las solicitudes. Vuelve a pulsar el botón para reintentar.")}</p>}
        {recentStatus==='success'&&!recent.length&&<p className="text-slate-600">{ptLabel("No hay solicitudes registradas.")}</p>}
        {recentStatus==='success'&&recent.map(item=><div key={item.id} className="rounded-xl border bg-slate-50 p-3">
          <p className="font-bold">{item.tipo==='PEDIDO'?ptLabel("Pedido"):'Contacto'} · {item.empresa||'—'}</p>
          <p className="text-sm">{item.origen==='DIRECTO'?ptLabel("Pedido directo"):[item.feria,item.feria_edicion].filter(Boolean).join(' · ')} · {new Date(item.created_at).toLocaleString(getActiveLocale())}</p>
          {item.modo_prueba&&<p className="text-sm font-bold text-amber-900">{ptLabel("Modo prueba")}</p>}
          <p className="text-sm font-semibold">Estado: {item.estado==='NOTIFICADA'?ptLabel("Correos enviados"):item.estado==='REGISTRADA_ERP'?ptLabel("Registrada en ERP"):item.estado==='PENDIENTE_EMAIL'?ptLabel("Correo pendiente"):ptLabel("Pendiente de revisión")}</p>
          <button type="button" onClick={()=>toggleDetail(item.id)} disabled={detailLoading===item.id} className={`${big} mt-2 border border-slate-300`}>{historyDetails[item.id]?ptLabel("Ocultar detalle"):ptLabel("Ver detalle")}</button>
          {historyDetails[item.id]&&<div className="mt-3 space-y-2 rounded-xl border bg-white p-3 break-words">
            {FAIR_CLIENT_GROUPS.flatMap(g=>g.fields).filter(([key])=>historyDetails[item.id].client?.[key]).map(([key,label])=><p key={key} className="text-sm"><b>{ptLabel(label)}:</b> {historyDetails[item.id].client[key]}</p>)}
            {historyDetails[item.id].client?.notes&&<p>{historyDetails[item.id].client.notes}</p>}
            {historyDetails[item.id].lines?.map((line,i)=><div key={i} className="border-t py-2"><b>{line.code} · {line.description}</b><p>{line.quantity} {line.unit}{line.agreedPrice!=null?' · '+line.agreedPrice+' '+line.currency:''}</p></div>)}
            {historyDetails[item.id].requestedDelivery&&<p>{ptLabel("Entrega solicitada")}: {historyDetails[item.id].requestedDelivery}</p>}
            {historyDetails[item.id].deliveryAddress&&<p>{ptLabel("Dirección de entrega")}: {historyDetails[item.id].deliveryAddress}</p>}
            {historyDetails[item.id].observations&&<p>{ptLabel("Observaciones")}: {historyDetails[item.id].observations}</p>}
            {historyDetails[item.id].mails?.map(mail=><p key={mail.destino_tipo}><b>{mail.destino_tipo==='INTERNO'?ptLabel("Correo a pedidos"):ptLabel("Agradecimiento al cliente")}:</b> {ptLabel(mail.estado==='ENVIADO'?'Enviado':mail.estado==='CANCELADO'?'Cancelado':mail.estado==='PENDIENTE'?'Pendiente':'Pendiente de revisión')}</p>)}
            {['admin','administracion'].includes(user?.role)&&item.estado!=='REGISTRADA_ERP'&&historyDetails[item.id].mails?.some(m=>m.revisable)&&<button type="button" className={`${big} border border-amber-300`} onClick={()=>reviewMail(item.id)}>{ptLabel("Revisar envío incierto sin reenviar")}</button>}
          </div>}
          {item.erp_referencia&&<p className="text-sm">{ptLabel("Referencia ERP")}: {item.erp_referencia}</p>}
          {['admin','administracion'].includes(user?.role)&&item.correos_pendientes&&item.estado!=='REGISTRADA_ERP'&&<button onClick={()=>sendPending(item.id)} className={`${big} mt-2 bg-blue-700 text-white`}>{ptLabel("Enviar correos pendientes (solo no iniciados)")}</button>}
                    {['admin','administracion'].includes(user?.role)&&item.tipo==='PEDIDO'&&item.estado!=='REGISTRADA_ERP'&&<div className="mt-3 space-y-2 rounded-xl border bg-white p-3">
            <p className="font-bold">{ptLabel("Solo Administración · Registro realizado en CDI Gest")}</p>
            <input className={field} value={erpFields[item.id]?.reference||''} onChange={e=>setErpFields(old=>({...old,[item.id]:{...old[item.id],reference:e.target.value}}))} aria-label={ptLabel("Referencia del pedido en CDI")} placeholder={ptLabel("Referencia del pedido en CDI")} />
            <label className="flex gap-2 text-sm"><input type="checkbox" className="h-6 w-6" checked={erpFields[item.id]?.verified===true} onChange={e=>setErpFields(old=>({...old,[item.id]:{...old[item.id],verified:e.target.checked}}))}/>{ptLabel(" He comprobado que el pedido está registrado y el stock actualizado en CDI.")}</label>
            <button disabled={Boolean(closing)} className={`${big} bg-slate-900 text-white`} onClick={()=>closeOrder(item.id)}>{ptLabel("Marcar como registrado en ERP")}</button>
          </div>}
        </div>)}
        {recentStatus==='success'&&historyTotal>0&&<div className="flex flex-wrap items-center justify-between gap-2"><button type="button" className={`${big} border`} disabled={historyPage<=1} onClick={()=>loadRecent(historyPage-1)}>{ptLabel("Anterior")}</button><span className="text-sm">{historyPage}/{Math.ceil(historyTotal/25)} · {historyTotal} {ptLabel("Solicitudes")}</span><button type="button" className={`${big} border`} disabled={historyPage*25>=historyTotal} onClick={()=>loadRecent(historyPage+1)}>{ptLabel("Siguiente")}</button></div>}
      </div>}
    </section>}
    {receipt&&message&&<div role="alert" className="rounded-xl bg-amber-50 p-3 text-amber-950">{uiPt(message)}</div>}
    {!receipt&&<div className="fair-draft-tools rounded-xl border border-slate-200 bg-white p-3">
      <p role="status" className="text-sm">{ptLabel(draftReady?(draftStatus||'Los borradores se guardan automáticamente.'): 'Recuperando borrador.')}</p>
      {draftReady&&fairDraftHasContent(JSON.parse(draftSnapshot))&&!uncertain&&<div className="flex flex-wrap gap-2 mt-2"><button type="button" className={`${big} border border-slate-300`} disabled={working} onClick={()=>queueDraft(requestKey.current,draftSnapshot).catch(()=>{})}>{ptLabel("Guardar borrador")}</button><button type="button" className={`${big} border border-slate-300`} disabled={working} onClick={discardDraft}>{ptLabel("Descartar borrador")}</button></div>}
      {uncertain&&<div className="mt-2"><p role="alert">{uiPt(message)}</p><button type="button" className={`${big} bg-blue-700 text-white`} onClick={recoverSubmission}>{ptLabel("Comprobar solicitud guardada")}</button></div>}
    </div>}
    {receipt ? <section className={`${panel} fair-receipt`} role="status">
      <FiCheckCircle size={36} className="text-emerald-700"/><h2 ref={receiptHeading} tabIndex={-1} className="fair-step-heading mt-3 text-2xl font-bold">{ptLabel("Solicitud guardada")}</h2>
      <p className="my-2">{uiPt(receipt.message)}</p><p className="break-all text-sm text-slate-600">{ptLabel("Referencia: ")}{receipt.id}</p>
      <div className="mt-3 space-y-1">{receipt.mails?.map(m=><p key={m.destino_tipo}>{(receipt.testMode??Boolean(mailTestRecipient)) ? (m.destino_tipo==='INTERNO'?ptLabel("Notificación interna de prueba"):ptLabel("Agradecimiento de prueba")) : (m.destino_tipo==='INTERNO'?ptLabel("Correo a pedidos"):ptLabel("Agradecimiento al cliente"))}: <b>{ptLabel(m.estado==='ENVIADO'?'Enviado':m.estado==='CANCELADO'?'Cancelado':m.estado==='PENDIENTE'?'Pendiente':'Pendiente de revisión')}</b></p>)}</div>
      <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{receipt.status==='REGISTRADA_ERP'?ptLabel("Registrada en ERP"):ptLabel("No se ha creado un pedido en CDI ni se han reservado metros.")}</p>
      <button className={`${big} mt-5 bg-slate-900 text-white`} onClick={reset}>{compact?ptLabel("Siguiente cliente"):ptLabel("Registrar otro contacto o pedido")}</button>
    </section> : <fieldset disabled={working||!draftReady||uncertain} aria-busy={working||!draftReady} className="fair-flow m-0 min-w-0 space-y-5 border-0 p-0">
      <section className={`${panel} fair-event`} hidden={mobileOrder}>
        <div className="fair-origin-options grid grid-cols-2 gap-2 mb-4" role="group" aria-label={ptLabel("Origen de la solicitud")}>
          <button type="button" className={`${big} border-2 ${origin==='FERIA'?'border-blue-700 bg-blue-50':'border-slate-200'}`} aria-pressed={origin==='FERIA'} onClick={()=>chooseOrigin('FERIA')}>{ptLabel("En feria")}</button>
          <button type="button" className={`${big} border-2 ${origin==='DIRECTO'?'border-blue-700 bg-blue-50':'border-slate-200'}`} aria-pressed={origin==='DIRECTO'} onClick={()=>chooseOrigin('DIRECTO')}>{ptLabel("Pedido directo (sin feria)")}</button>
        </div>
        <div className="fair-desktop-setup">
        <h2 className="mb-3 text-xl font-bold">{ptLabel("1. ¿Qué necesitas hacer?")}</h2>
        {origin==='FERIA'&&<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button type="button" aria-pressed={type==='CONTACTO'} disabled={working} onClick={()=>{if(type==='CONTACTO'||(lines.length&&!window.confirm(ptNotify('¿Descartar los artículos de esta solicitud y registrar solo el contacto?'))))return;clearOrder();setType('CONTACTO');}} className={`${big} flex items-center gap-3 border-2 text-left ${type==='CONTACTO'?'border-blue-700 bg-blue-50':'border-slate-200 bg-white'}`}><FiUsers size={28}/>{ptLabel(" Registrar visita (cliente nuevo o existente)")}</button>
          <button type="button" aria-pressed={type==='PEDIDO'} disabled={working} onClick={()=>{if(type==='PEDIDO')return;setType('PEDIDO');invalidateAvailability();}} className={`${big} flex items-center gap-3 border-2 text-left ${type==='PEDIDO'?'border-blue-700 bg-blue-50':'border-slate-200 bg-white'}`}><FiClipboard size={28}/>{ptLabel(" Solicitar pedido")}</button>
        </div>}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <label htmlFor="ferias-registrador" className="flex items-center gap-2 font-semibold text-slate-900">
            <FiShield className="shrink-0 text-slate-600" aria-hidden="true" />{ptLabel(" Comercial que realiza el registro *")}</label>
          <input id="ferias-registrador" className={`${field} mt-2 border-slate-200 bg-slate-100 font-semibold`} value={registrarName || 'Usuario no identificado'} readOnly aria-readonly="true" />
          <p className="mt-2 text-sm text-slate-600">{ptLabel("Se identifica automáticamente con tu sesión y no puede modificarse. Quedará registrado tanto en contactos como en pedidos.")}</p>
          {kind==='NUEVO'&&!hasAssignedRepresentative&&<p role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-950">{ptLabel("Tu usuario no tiene representante comercial asignado. Solicita al administrador que lo configure antes de registrar contactos o pedidos de clientes nuevos. Los clientes existentes mantienen el representante asignado en el ERP.")}</p>}
        </div>
        </div>
        {origin==='FERIA'&&<><label className="fair-event-label mt-5 block font-semibold" htmlFor="fair">{compact?ptLabel("Feria actual"):ptLabel("Nombre de la feria *")}</label>
        <select id="fair" className={`${field} mt-2`} disabled={working} value={fairSelection} onChange={e=>{const value=e.target.value;setFairSelection(value);setFair(value==='__other__'?'':value);}}>
          <option value="">{ptLabel("Seleccionar feria")}</option>{habitualFairs.map(name=><option key={name} value={name}>{name}</option>)}<option value="__other__">{ptLabel("Otra feria…")}</option>
        </select>
        {fairSelection==='__other__'&&<input aria-label={ptLabel("Nombre de otra feria")} className={`${field} mt-2`} disabled={working} value={fair} onChange={e=>setFair(e.target.value)} maxLength={120} placeholder={ptLabel("Escribe el nombre de la feria")}/>}
        <label className="mt-3 block font-semibold">{ptLabel("Edición (año)")}<input type="number" inputMode="numeric" min="1900" max="2200" className={`${field} mt-1`} value={edition} onChange={e=>setEdition(e.target.value)}/></label></>}
      </section>
      <section className={`${panel} fair-customer`} hidden={mobileOrder}>
        <h2 ref={mobileOrder?null:mobileHeading} tabIndex={-1} className="fair-step-heading mb-4 text-xl font-bold">{compact?'01 · Cliente':ptLabel("2. Datos del cliente")}</h2>
        {compact&&kind==='NUEVO'&&!hasAssignedRepresentative&&<p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">{ptLabel("Tu usuario no tiene representante asignado. Puedes registrar clientes existentes.")}</p>}
        <p className="fair-desktop-copy mb-4 rounded-xl bg-blue-50 p-3 text-sm font-semibold text-blue-950">{origin==='DIRECTO'?ptLabel("Selecciona la ficha del cliente o registra un cliente nuevo. El pedido seguirá la misma tramitación de Administración, sin asociarlo a una feria."):ptLabel("Si el visitante ya es cliente de CJM, selecciónalo en «Ya es cliente» aunque solo venga a saludarnos. Así figurará correctamente como visitante en el Excel de su representante.")}</p>
        <div className="fair-customer-tabs mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button type="button" aria-pressed={kind==='EXISTENTE'} className={`${big} border-2 ${kind==='EXISTENTE'?'border-blue-700 bg-blue-50':'border-slate-200'}`} disabled={working} onClick={()=>selectClientKind('EXISTENTE')}>{ptLabel("Ya es cliente")}</button>
          <button type="button" aria-pressed={kind==='NUEVO'} className={`${big} border-2 ${kind==='NUEVO'?'border-blue-700 bg-blue-50':'border-slate-200'}`} disabled={working} onClick={()=>selectClientKind('NUEVO')}>{compact?ptLabel("Cliente nuevo"):ptLabel("Es un cliente nuevo")}</button>
        </div>
        {kind==='EXISTENTE'?<>
          {!clientCode&&<div><SearchBarClients
            inputId="search-client" searchTerm={clientQuery} setSearchTerm={setClientQuery}
            suggestions={clientOptions} setSuggestions={setClientOptions}
            handleSuggestionClick={option=>chooseExisting(option.fairClient)} handleSearchEnter={()=>{}}
            searchScope="ferias" loadSuggestions={loadFairClientSuggestions}
            label={compact?ptLabel("Buscar cliente"):ptLabel("Buscar cliente por empresa, código, NIF, correo o localidad")}
            placeholder={ptLabel("Empresa, código, NIF, correo…")} showSearchButton={false}
            debounceMs={180} selectFirstOnEnter trustServerMatches
            suggestionDetail={item=>[item.fairClient.city,item.fairClient.country].filter(Boolean).join(' · ')}
          />{compact&&<div className="fair-quick-capture"><span>{ptLabel("¿Es un contacto nuevo?")}</span><button type="button" className={`${big} fair-capture-toggle w-full bg-slate-900 text-white`} onClick={()=>selectClientKind('NUEVO',{openCapture:true})}><FiCamera aria-hidden="true"/>{ptLabel(" Leer tarjeta")}</button><button type="button" className="fair-secondary-action" onClick={()=>selectClientKind('NUEVO')}>{ptLabel("Introducir datos manualmente")}</button></div>}</div>}
          {!!clientCode&&<><p className="mt-3 rounded-xl bg-emerald-50 p-3 text-emerald-900">{ptLabel("Cliente seleccionado: ")}<strong>{client.company}</strong> · {clientCode}</p><button type="button" className={`${big} mt-2 border border-slate-300`} onClick={()=>{if(!confirmCustomerChange())return;clearOrder();setClientCode('');setClient(blankClient());setClientQuery('');setClientOptions([]);setThankYou(true);setPrivacy(false);setLanguage('es');}}>{ptLabel("Cambiar cliente")}</button>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">{[['contact','Persona de contacto','text'],['email','Correo electrónico','email'],['phone','Teléfono','tel'],['mobile','Móvil','tel']].map(([key,label,inputType])=><label key={key} className={key==='mobile'?'fair-existing-mobile-field':''}>{label}<input type={inputType} className={field} disabled={working} value={client[key]||''} onChange={e=>updateClient(key,e.target.value)}/></label>)}</div>
          <details className="mt-3"><summary className="cursor-pointer font-semibold">Ver ficha completa</summary>{client.representativeCode&&<p className="mt-2 text-sm">Representante: {client.representativeCode}</p>}{FAIR_CLIENT_GROUPS.map(g=><div key={g.id} className="mt-3"><h3 className="font-semibold">{ptLabel(g.title)}</h3>{g.fields.filter(([key])=>client[key]).map(([key,label])=><p key={key} className="text-sm">{ptLabel(label)}: {client[key]}</p>)}</div>)}</details></>}
        </>:<>
          <div className="fair-card-capture rounded-xl bg-blue-50 p-4 text-sm text-blue-950" aria-busy={working}>
            {compact&&<button type="button" ref={captureToggle} aria-expanded={captureOpen} aria-controls="fair-capture-tools" className={`${big} fair-capture-toggle w-full bg-slate-900 text-white`} onClick={()=>setCaptureOpen(open=>!open)}><FiCamera aria-hidden="true"/>{captureOpen?ptLabel("Ocultar lector"):cardPhotos.some(Boolean)?ptLabel("Repetir / añadir cara"):ptLabel("Leer tarjeta")}<FiChevronDown aria-hidden="true"/></button>}
            <div id="fair-capture-tools" hidden={compact&&!captureOpen}>
            <p className="fair-desktop-copy"><strong>{ptLabel("¿Te han entregado una tarjeta de visita?")}</strong>{ptLabel(" Fotografía, selecciona o pega una o ambas caras con buena luz. El sistema rellenará únicamente los datos que pueda leer y podrás corregirlos antes de enviar.")}</p>
            <p id="fair-ocr-notice" className="mt-3 text-sm">{ptLabel("Al pulsar Leer tarjeta autorizas el envío de las fotos al servicio externo NVIDIA para extraer los datos. Informa al visitante antes de utilizarlo; también puedes introducir los datos manualmente.")}</p>
            {ocrConfigured===true?<div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {['Cara delantera','Cara trasera (opcional)'].map((label,side)=><details key={side} className={`fair-photo-side ${side===0?'fair-photo-front':'fair-photo-back'} min-w-0 rounded-xl border border-blue-200 bg-white p-3`} open={!compact||side===0||Boolean(cardPhotos[side])||undefined}>
                  <summary className="fair-photo-summary font-semibold">{side===0?ptLabel("Cara delantera"):ptLabel("Añadir segunda cara (opcional)")}</summary>
                  <div className="fair-card-heading"><p className="font-semibold">{ptLabel(label)}</p><span className="fair-card-state">{cardPhotos[side]?ptLabel("Foto preparada"):ptLabel("Sin foto")}</span></div>
                  {cardPhotos[side]?<img src={cardPhotos[side].data} alt={ptLabel("Vista previa: {p0}", {p0: (label)})} className="h-36 w-full rounded-lg bg-slate-100 object-contain"/>:<div className="fair-photo-placeholder flex h-36 flex-col gap-2 items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-500"><FiCamera size={28} aria-hidden="true"/><span>{ptLabel("Fotografía o pega una imagen")}</span></div>}
                  <label className={`${big} relative mt-2 flex cursor-pointer items-center justify-center gap-2 border border-slate-300 text-center focus-within:ring-4 focus-within:ring-blue-300 ${working?'opacity-50':''}`}><FiCamera/> {cardPhotos[side]?ptLabel("Repetir foto"):compact?ptLabel("Hacer foto"):ptLabel("Añadir foto")}<input aria-label={ptLabel("Fotografiar {p0}", {p0: (label)})} type="file" accept="image/*" capture="environment" className="sr-only" onChange={e=>captureCard(e,side)} disabled={working}/></label>
                  <label className={`${big} relative mt-2 flex cursor-pointer items-center justify-center gap-2 border border-slate-300 text-center focus-within:ring-4 focus-within:ring-blue-300`}><FiPlus/>{ptLabel(" Elegir imagen")}<input aria-label={ptLabel("Elegir imagen de {p0}", {p0: (label)})} type="file" accept="image/*" className="sr-only" onChange={e=>captureCard(e,side)} disabled={working}/></label>
                  <textarea rows={2} readOnly value="" disabled={working} onPaste={e=>pasteCard(e,side)} aria-label={ptLabel("Pegar imagen de {p0}", {p0: (label)})} placeholder={compact?ptLabel("Pegar foto (mantén pulsado)"):ptLabel("Haz clic aquí y pulsa Ctrl+V")} className="fair-photo-paste mt-2 w-full resize-none rounded-lg border border-dashed border-blue-400 bg-blue-50 p-3 text-center text-sm text-blue-900 focus:ring-2 focus:ring-blue-500"/>
                  {cardPhotos[side]&&<button type="button" disabled={working} className={`${big} mt-2 w-full text-slate-700`} onClick={()=>{setCardPhotos(old=>old.map((photo,index)=>index===side?null:photo));setOcrNotice(null);}}><FiTrash2 className="inline"/>{ptLabel(" Quitar foto")}</button>}
                </details>)}
              </div>
              <button type="button" disabled={working||!cardPhotos.some(Boolean)} aria-describedby="fair-ocr-notice" onClick={readCard} className={`${big} flex w-full items-center justify-center gap-2 bg-slate-900 text-white`}><FiCamera/> {working?workLabel:cardPhotos.filter(Boolean).length===2?ptLabel("Leer ambas caras"):ptLabel("Leer tarjeta")}</button>
            </div>
              :<div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{ocrConfigured===null?ptLabel("Comprobando disponibilidad del lector…"):ocrConfigured==='error'?ptLabel("No se pudo comprobar el lector. Reintenta o completa la ficha manualmente."):ptLabel("La lectura automática no está configurada en el servidor. Puedes completar la ficha manualmente.")}{ocrConfigured==='error'&&<button type="button" className={`${big} mt-2 border border-amber-300`} onClick={()=>{setOcrConfigured(null);setStatusRetry(v=>v+1);}}>{ptLabel("Reintentar comprobación")}</button>}</div>}
            <p className="fair-ocr-storage mt-3 flex items-start gap-2 text-xs leading-relaxed text-blue-900"><FiShield className="mt-0.5 shrink-0"/>{ptLabel("Stock+ no guarda las fotos en la ficha de clientes. Se envían a NVIDIA únicamente al pulsar el botón de lectura.")}</p>
            </div>
            {compact&&!captureOpen&&<p className="fair-manual-hint">{ptLabel("O completa los datos manualmente.")}</p>}
            {ocrNotice&&<div role={ocrNotice.error?'alert':'status'} className={`mt-3 rounded-xl border p-3 text-sm font-semibold ${ocrNotice.error?'border-amber-300 bg-amber-50 text-amber-950':'border-emerald-300 bg-emerald-50 text-emerald-900'}`}>{uiPt(ocrNotice.text)} {ocrNotice.error&&ptLabel("Puedes continuar introduciendo los campos manualmente.")}</div>}
          </div>
          <div className="fair-desktop-copy fair-completion mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-blue-950" aria-live="polite">
            <p className="font-semibold">{ptLabel("Datos recomendados: ")}{completion.complete} de {completion.total}</p>
            <progress className="fair-completion-bar" aria-label={ptLabel("Datos recomendados completados")} value={completion.complete} max={completion.total}/>
            <p className="mt-1 text-sm">{ptLabel("No es necesario rellenarlo todo. Cuanta más información aporte el cliente, más fácil será crear su ficha en CDI Gest.")}</p>
            {!!completion.missing.length && <p className="mt-2 text-sm"><strong>{ptLabel("Si puedes, pregunta por:")}</strong> {completion.missing.slice(0,5).map(label => ptLabel(label)).join(', ')}{completion.missing.length>5?'…':''}</p>}
            <p className="mt-2 text-sm">{ptLabel("Obligatorios: empresa, persona de contacto y un correo o teléfono. Para enviar agradecimiento hace falta correo.")}</p>
          </div>
          {compact&&<div className="fair-essential-fields">{FAIR_CLIENT_GROUPS[0].fields.filter(([key])=>['company','contact','email','phone'].includes(key)).map(([key,label,maxLength,inputType])=><label key={key} className="block font-semibold">{key==='company'?'Empresa':key==='contact'?ptLabel("Persona de contacto"):label}{['company','contact'].includes(key)?' *':''}<input className={`${field} mt-1`} type={inputType} aria-required={['company','contact'].includes(key)||undefined} maxLength={maxLength} value={client[key]||''} onChange={e=>updateClient(key,e.target.value)} autoComplete={key==='email'?'email':key==='phone'?'tel':'off'}/></label>)}
            {client.mobile&&<p className="fair-manual-hint">{ptLabel("Móvil: ")}{client.mobile}{ptLabel(" · editable en Más datos de la ficha.")}</p>}
            <p className="fair-manual-hint">{ptLabel("Empresa, contacto y al menos un correo o teléfono.")}</p></div>}
          <details className="fair-extra-fields mt-4" open={!compact||undefined}><summary className="fair-extra-summary font-semibold">{ptLabel("Más datos de la ficha · ")}{completion.complete}/{completion.total} recomendados</summary>
          <div className="mt-3 space-y-3">{FAIR_CLIENT_GROUPS.map((group,index)=><details key={group.id} className="rounded-xl border border-slate-200 bg-white p-4" open={!compact&&index===0 || undefined}>
            <summary className="cursor-pointer select-none text-lg font-bold text-slate-900">{ptLabel(group.title)}<span className="mt-1 block text-sm font-normal text-slate-600">{ptLabel(group.description)} · {group.fields.filter(([key])=>String(client[key]||'').trim()).length}/{group.fields.length} campos</span></summary>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">{group.fields.filter(([key])=>!compact||!['company','contact','email','phone'].includes(key)).map(([key,label,maxLength,inputType])=><label key={key} className="block font-semibold">{ptLabel(label)}{['company','contact'].includes(key)?' *':''}
              <input className={`${field} mt-2`} type={inputType} aria-required={['company','contact'].includes(key)||undefined} maxLength={maxLength} disabled={working} value={client[key]||''} onChange={e=>updateClient(key,e.target.value)} autoComplete={key==='email'?'email':key==='phone'?'tel':'off'} />
            </label>)}</div>
            {group.id==='entrega'&&<button type="button" className={`${big} mt-4 border border-slate-300 bg-slate-50 text-slate-900`} disabled={working} onClick={()=>setClient(old=>({ ...old,
              shippingAddress:old.shippingAddress||old.address, shippingPostalCode:old.shippingPostalCode||old.postalCode,
              shippingCity:old.shippingCity||old.city,shippingProvince:old.shippingProvince||old.province,
              shippingCountry:old.shippingCountry||old.country,
            }))}>{ptLabel("Usar los datos de dirección fiscal como entrega")}</button>}
          </details>)}</div>
          <label className="mt-4 block font-semibold">{ptLabel("Observaciones adicionales del cliente")}<textarea rows={3} className={`${field} mt-2`} value={client.notes} disabled={working} onChange={e=>updateClient('notes',e.target.value)} maxLength={1500}/></label></details>
          <div className="fair-privacy mt-4 space-y-3 rounded-xl bg-slate-50 p-4">
            <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-6 w-6 flex-shrink-0" checked={privacy} onChange={e=>setPrivacy(e.target.checked)}/><span>{ptLabel("Confirmo que la persona facilitó estos datos para gestionar el contacto o pedido solicitado.")}</span></label>
          </div>
        </>}
          <div className="fair-mail-settings mt-4 space-y-3 rounded-xl bg-slate-50 p-4" hidden={mobileClientPending}>
            <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-6 w-6 flex-shrink-0" checked={sendThankYou} disabled={!validClientEmail||working} onChange={e=>setThankYou(e.target.checked)}/><span><b>{compact?ptLabel("Enviar agradecimiento"):ptLabel("Enviar correo de agradecimiento al cliente")}</b><span className="fair-desktop-copy block text-sm text-slate-600">{origin==='DIRECTO'?ptLabel("Agradecimiento por la solicitud de pedido, sin confirmar el pedido ni reservar stock."):ptLabel("Agradecimiento por visitarnos en la feria, sin publicidad ni registro automático en el ERP.")}</span></span></label>
            {!validClientEmail&&<p className="text-sm text-slate-600">{compact?ptLabel("Sin correo válido: solo notificación interna."):ptLabel("Sin correo válido no se enviará el agradecimiento. Si el cliente facilita su correo, podrás activarlo automáticamente.")}</p>}
            {sendThankYou&&<label className="block font-semibold">{ptLabel("Idioma del agradecimiento")}<select className={`${field} mt-2`} value={language} onChange={e=>setLanguage(e.target.value)}>
                <option value="es">{ptLabel("Español")}</option><option value="en">English</option><option value="fr">Français</option><option value="pt">Português</option>
              </select></label>}
          </div>
      </section>
      {!compact&&type==='CONTACTO'&&<section className={`${panel} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}><div><h3 className="font-bold">{ptLabel("¿También quiere realizar un pedido?")}</h3><p className="text-sm text-slate-600">{ptLabel("No tendrás que volver a rellenar el cliente.")}</p></div><button className={`${big} bg-blue-700 text-white`} disabled={working} onClick={()=>{setType('PEDIDO');invalidateAvailability();}}>{ptLabel("Añadir pedido ")}<FiPlus className="inline"/></button></section>}
      {type==='PEDIDO'&&<section className={`${panel} fair-order`} hidden={compact&&!mobileOrder}>
        {compact&&<div className="fair-order-customer"><button type="button" className="fair-back-button" onClick={goToCustomer}><FiArrowLeft aria-hidden="true"/>{ptLabel(" Volver al cliente")}</button><strong>{client.company}</strong><span>{origin==='DIRECTO'?ptLabel("Pedido directo"):`${fair} · ${edition}`}</span></div>}
        <div className="fair-order-heading"><h2 ref={mobileOrder?mobileHeading:null} tabIndex={-1} className="fair-step-heading text-xl font-bold">{compact?ptLabel("02 · Artículos"):ptLabel("3. Artículos solicitados")}</h2><span className="text-sm font-semibold">{lines.length}{ptLabel("/25 artículos")}</span></div>
        <div className="fair-stock-panel mt-3">
          <div className="min-w-0"><h3 className="font-bold flex items-center gap-2"><FiPackage aria-hidden="true"/>{ptLabel(" Existencias")}</h3><p className="text-sm">{ptLabel("Consulta opcional · almacén 00. Puedes enviar sin stock.")}</p></div>
          <button type="button" disabled={checking||working||!quantitiesReady} onClick={check} className={`${big} fair-stock-button bg-blue-700 text-white`}><FiRefreshCw aria-hidden="true"/>{checking?ptLabel("Consultando…"):availability?ptLabel("Actualizar stock"):'Consultar stock'}</button>
          <div role="status" className="fair-stock-status text-sm">{stockError|| (checking?ptLabel("Consultando existencias…"):availability?(availability.canSubmit?ptLabel("Disponibilidad orientativa suficiente."):ptLabel("Stock insuficiente o sin confirmar. Puedes enviar igualmente.")):!lines.length?ptLabel("Añade artículos para consultar."):!quantitiesReady?ptLabel("Completa las cantidades para consultar."):ptLabel("Stock sin consultar."))}</div>
        </div>
        <label htmlFor="search-product" className="mt-4 block font-semibold">{ptLabel("Buscar y añadir artículo")}</label>
        <div className="relative mt-2"><FiSearch className="absolute left-4 top-4" aria-hidden="true"/><input ref={productInput} id="search-product" className={`${field} pl-11`} value={productQuery} onChange={e=>{productSearchVersion.current++;setProductNotice('');setProductSearchState(e.target.value.trim().length>=2?'loading':'idle');setProductQuery(e.target.value);setProductOptions([]);}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();const exact=productOptions.find(p=>p.code.toUpperCase()===productQuery.trim().toUpperCase());if(exact||productOptions.length===1)addProduct(exact||productOptions[0]);}}} placeholder={ptLabel("Referencia, colección o descripción")} autoComplete="off" enterKeyHint="search"/></div>
        <div role="status" className="mt-1 text-sm text-slate-600">{productSearchState==='loading'?ptLabel("Buscando artículos…"):productSearchState==='error'?ptLabel("No se pudo buscar. Modifica el texto para reintentar."):productSearchState==='success'&&!productOptions.length?ptLabel("No hay artículos con esa búsqueda. Prueba otro término."):productNotice}</div>
        {!!productOptions.length&&<ul className="fair-product-results mt-2 space-y-1">{productOptions.map(p=><li key={p.code}><button type="button" className="fair-product-option w-full rounded-xl border border-slate-200 bg-slate-50 text-left" onClick={()=>addProduct(p)}><span className="min-w-0"><b>{p.code}</b><span className="block text-sm">{p.description}</span>{(p.collection||fairProductUnit(p.productType,p.description,p.productFamily))&&<span className="block text-xs text-slate-600">{[p.collection,fairProductUnit(p.productType,p.description,p.productFamily)==='m'?ptLabel('Metros'):fairProductUnit(p.productType,p.description,p.productFamily)==='ud'?ptLabel('Unidades'):''].filter(Boolean).join(' · ')}</span>}</span><span className="fair-product-action">{lines.some(l=>l.code===p.code)?<FiCheckCircle size={20}/>:<FiPlus size={20}/>}<span>{lines.some(l=>l.code===p.code)?ptLabel('Editar'):ptLabel('Añadir')}</span></span></button></li>)}</ul>}
        <div className="mt-4 space-y-3">{lines.map(line=>{
          const automaticUnit=fairProductUnit(line.productType,line.description,line.productFamily);
          const info=availability?.items?.find(i=>i.code===line.code);
          const stockKnown=Number.isFinite(info?.available);
          const sufficient=stockKnown&&info.available>=Number(String(line.quantity).replace(',','.'));
          return <div key={line.code} className="fair-order-line rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><strong>{line.code}</strong><p className="text-sm">{line.description}</p></div><button type="button" aria-label={ptLabel("Quitar {p0}", {p0: (line.code)})} className="shrink-0 rounded-lg p-2 text-red-700" onClick={()=>{setLines(old=>old.filter(l=>l.code!==line.code));invalidateAvailability();}}><FiTrash2 size={20}/></button></div>
            <div className="fair-quantity-grid mt-2"><label className="font-semibold text-sm">{ptLabel("Cantidad ")}<input ref={el=>{if(el)quantityInputs.current.set(line.code,el);else quantityInputs.current.delete(line.code);}} inputMode={line.unit==='ud'?'numeric':'decimal'} enterKeyHint="next" aria-invalid={line.quantity!==''&&!validQuantity(line)} className={`${field} mt-1`} value={line.quantity} onChange={e=>changeLine(line.code,'quantity',e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&validQuantity(line)){e.preventDefault();productInput.current?.focus();}}} placeholder={line.unit==='ud'?'3':ptLabel("Ej. 5,5")}/></label>
              <label className="font-semibold text-sm">{ptLabel("Unidad")}{automaticUnit?<input className={`${field} mt-1 bg-slate-100`} value={ptLabel(automaticUnit==='m'?'Metros':'Unidades')} readOnly aria-readonly="true" title={ptLabel("Unidad automática según el tipo de artículo")}/>:<select className={`${field} mt-1`} value={line.unit} onChange={e=>changeLine(line.code,'unit',e.target.value)}><option value="">{ptLabel("Elegir unidad")}</option><option value="m">{ptLabel("Metros")}</option><option value="ud">{ptLabel("Unidades")}</option></select>}</label></div>
            {line.quantity!==''&&!validQuantity(line)&&<p className="mt-1 text-sm text-red-700">{ptLabel(!line.unit?'Elegir unidad':line.unit==='ud'?'Introduce una cantidad entera de unidades (máximo 100.000).':'Introduce una cantidad positiva en metros (máximo 100.000).')}</p>}
            {info&&<div className="fair-line-stock mt-3" data-stock={stockKnown?(sufficient?'enough':'low'):'unknown'}><strong>{stockKnown?(sufficient?'Stock suficiente':info.available===0?ptLabel("Sin stock"):'Stock insuficiente'):ptLabel("Stock sin confirmar")}</strong><div className="fair-stock-values"><span>{ptLabel("Libre ")}<b>{stockKnown?info.available:'—'}</b></span><span>Reservado <b>{info.reserved??'—'}</b></span><span>{ptLabel("Por servir ")}<b>{info.pendingServe??'—'}</b></span></div></div>}
            <details className="mt-2"><summary className="cursor-pointer font-semibold text-sm">{ptLabel("Precio acordado (opcional)")}</summary><div className="fair-quantity-grid mt-2"><label className="font-semibold">{ptLabel("Precio")}<input type="number" min="0" step="0.01" className={`${field} mt-1`} value={line.agreedPrice} onChange={e=>changeLine(line.code,'agreedPrice',e.target.value)} placeholder={ptLabel("Sin precio pactado")} />
              </label><label className="font-semibold">{ptLabel("Moneda")}<select className={`${field} mt-1`} value={line.currency} onChange={e=>changeLine(line.code,'currency',e.target.value)}>
                <option value="EUR">EUR</option><option value="USD">USD</option><option value="GBP">GBP</option></select></label></div></details>
          </div>})}</div>
        {!!lines.length&&<button type="button" className={`${big} fair-add-more mt-3 w-full border border-slate-300`} onClick={()=>productInput.current?.focus()}><FiPlus className="inline" aria-hidden="true"/>{ptLabel(" Añadir otro artículo")}</button>}
        <section className="mt-5 min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
          <h3 className="mb-3 text-base font-semibold">{ptLabel("Dirección de entrega")}</h3>
          <label className="block min-w-0 text-sm font-semibold">{ptLabel("Selecciona la dirección")}
            <select className={`${field} mt-2 max-w-full`} value={deliveryChoice} onChange={event=>chooseDelivery(event.target.value)}>
              <option value="auto">{autoDelivery?(autoDelivery.source==='principal'?ptLabel("Dirección de la ficha"):ptLabel("Última dirección utilizada")):ptLabel("Sin dirección habitual")}{autoDelivery?` — ${autoDelivery.address}`:''}</option>
              {deliveryOptions.slice(1).map(option=><option key={option.id} value={option.id}>{option.address}{option.postalCode||option.city?` — ${[option.postalCode,option.city].filter(Boolean).join(' ')}`:''}{option.lastUsed?` (${option.lastUsed})`:''}</option>)}
              {missingDelivery&&<option value={deliveryChoice}>{ptLabel("Dirección guardada en el borrador")}</option>}
              <option value="manual">{ptLabel("Otra dirección (escribir manualmente)")}</option>
            </select>
          </label>
          {deliveryStatus==='loading'&&<p role="status" className="mt-2 text-sm text-slate-600">{ptLabel("Buscando direcciones de entregas anteriores…")}</p>}
          {deliveryStatus==='error'&&<div role="status" className="mt-2 text-sm text-amber-800">{ptLabel("No se pudieron cargar las direcciones anteriores.")} <button type="button" className="font-semibold underline" onClick={()=>setDeliveryRetry(value=>value+1)}>{ptLabel("Reintentar")}</button></div>}
          <label className="mt-3 block min-w-0 text-sm font-semibold">{ptLabel("Dirección completa")}
            <textarea className={`${field} mt-2 min-w-0 resize-y break-words ${deliveryChoice==='manual'||(!autoDelivery&&deliveryChoice==='auto')?'':'bg-slate-100'}`} rows={3}
              maxLength={FAIR_DELIVERY_ADDRESS_MAX} value={effectiveDeliveryAddress}
              readOnly={deliveryChoice!=='manual'&&!(deliveryChoice==='auto'&&!autoDelivery)}
              onChange={event=>{setDeliveryChoice('manual');setDeliveryAddress(event.target.value);}}
              placeholder={ptLabel("Calle y número, código postal, localidad, provincia y país")} />
          </label>
        </section>
        <details className="mt-4"><summary className="cursor-pointer font-semibold">{ptLabel("Fecha de entrega y observaciones (opcional)")}</summary>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2"><label className="font-semibold">Entrega solicitada<input className={`${field} mt-2`} value={delivery} onChange={e=>setDelivery(e.target.value)} placeholder={ptLabel("Ej. Lo antes posible")}/></label><label className="font-semibold">{ptLabel("Notas del pedido")}<textarea rows={2} className={`${field} mt-2`} value={notes} onChange={e=>setNotes(e.target.value)}/></label></div></details>
      </section>}
      <div ref={messageRef} role="alert" className="fair-form-message">{message&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-4 font-semibold text-amber-950">{uiPt(message)}</div>}</div>
      <section className={`${panel} fair-final-section`} hidden={mobileClientPending}>
        <h2 className="fair-desktop-copy mb-2 text-xl font-bold">{type==='CONTACTO'?'3':'4'}{ptLabel(". Revisar y enviar")}</h2>
        {type==='CONTACTO'&&<details className="mb-3"><summary className="cursor-pointer font-semibold">{ptLabel("Observaciones de la visita (opcional)")}</summary><textarea aria-label={ptLabel("Observaciones de la visita")} className={`${field} mt-2`} rows={2} maxLength={1500} value={notes} onChange={e=>setNotes(e.target.value)}/></details>}
        <p className="fair-desktop-copy mb-4">{mailTestRecipient?<>{ptLabel("Modo prueba: los correos se dirigirán a ")}<b>{mailTestRecipient}</b>.</>:<>{ptLabel("La información llegará a ")}<b>pedidos@cjmgroup.es</b>{sendThankYou?ptLabel(" y se enviará un agradecimiento a {p0}", {p0: (client.email)}):""}.</>}{ptLabel(" No se crea un pedido en el ERP.")}</p>
        <button type="button" hidden={compact} disabled={working||!registrarName||(kind==='NUEVO'&&!hasAssignedRepresentative)||type==='PEDIDO'&&!quantitiesReady} onClick={submit} className={`${big} flex w-full items-center justify-center gap-2 bg-emerald-700 text-white`}><FiMail size={22}/>{working?workLabel:type==='PEDIDO'?ptLabel("Enviar solicitud de pedido"):ptLabel("Registrar contacto y enviar correo")}</button>
      </section>
      {compact&&<div className="fair-mobile-actions" aria-label={ptLabel("Acciones de la solicitud")}>
        <p className="fair-action-summary" aria-live="polite">{working?workLabel:mobileClientPending?ptLabel("Selecciona o registra un cliente"):mailTestRecipient?'Modo prueba · '+mailTestRecipient:mobileOrder?ptLabel("{p0} artículos · Stock opcional", {p0: (lines.length)}):sendThankYou?ptLabel("Correo interno + agradecimiento"):ptLabel("Correo interno · sin reserva")}</p>
        {mobileClientPending?(type==='PEDIDO'&&origin==='FERIA'?<button type="button" className="fair-secondary-action" onClick={cancelMobileOrder}>{ptLabel("Cancelar pedido · solo contacto")}</button>:null):mobileOrder?<button type="button" className={`${big} fair-primary-action`} disabled={working||!quantitiesReady} onClick={submit}><FiMail aria-hidden="true"/>{ptLabel(" Enviar solicitud")}</button>:type==='PEDIDO'?<><button type="button" className={`${big} fair-primary-action`} onClick={startMobileOrder}>{ptLabel("Continuar pedido")}</button>{origin==='FERIA'&&<button type="button" className="fair-secondary-action" onClick={cancelMobileOrder}>{ptLabel("Cancelar pedido · solo contacto")}</button>}</>:<><button type="button" className={`${big} fair-primary-action`} disabled={working||!registrarName||(kind==='NUEVO'&&!hasAssignedRepresentative)} onClick={submit}><FiMail aria-hidden="true"/> {ptLabel("Enviar contacto")}</button><button type="button" className="fair-secondary-action" disabled={working} onClick={startMobileOrder}><FiPlus aria-hidden="true"/>{ptLabel(" Añadir pedido")}</button></>}
      </div>}
    </fieldset>}
  </div>;
}
