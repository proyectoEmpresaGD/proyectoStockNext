// Run explicitly from the server directory. No database or real customer data.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { createFairCardOcr, resolveFairOcrConfig, describeFairOcrModel, FAIR_OCR_VERSION } from '../services/feriasOcr.js';

if(process.argv.includes('--help')) {
  console.log('node scripts/diagnoseFeriasOcr.mjs [--config-only|--omni]\n--config-only: sin llamadas externas, muestra la configuración efectiva. --omni: prueba únicamente Omni.\nPrueba ambos modelos por separado con tarjeta ficticia. Usa NVIDIA_API_KEY de server/.env o del entorno. Puede consumir cuota. No imprime la clave ni las respuestas completas.');
  process.exit(0);
}
// Match normal dotenv precedence: shell variables override the file unless override is explicit.
const envPath=resolve(process.env.DOTENV_CONFIG_PATH||'.env');
const expectedPath=fileURLToPath(new URL('../.env',import.meta.url));
if(!process.env.DOTENV_CONFIG_PATH&&envPath!==expectedPath) console.warn('Ejecuta este script desde server para reproducir la carga de .env del backend.');
let parse= parseEnv;
try {const dotenv=await import('dotenv');parse=dotenv.parse;} catch(e) {if(e.code!=='ERR_MODULE_NOT_FOUND') throw e;console.warn('dotenv no instalado; se usa el analizador nativo de Node.');}
let fromFile={};
try {fromFile=parse(await readFile(envPath,'utf8'));} catch(e) {if(e.code!=='ENOENT') {console.error('No se pudo analizar el .env.');process.exit(1);}}
const keys=['FERIAS_OCR_MODEL','FERIAS_OCR_FALLBACK_MODEL','FERIAS_OCR_RESPONSE_FORMAT','NVIDIA_OCR_MODEL'];
const inherited=Object.fromEntries(keys.filter(k=>Object.hasOwn(process.env,k)).map(k=>[k,process.env[k]]));
const override=Boolean(process.env.DOTENV_CONFIG_OVERRIDE);
const env=override?{...process.env,...fromFile}:{...fromFile,...process.env};
const cfg=resolveFairOcrConfig(env);
console.log('Version OCR:',FAIR_OCR_VERSION);
console.log('Archivo .env comprobado:',envPath);
for(const key of keys) {
  const source=Object.hasOwn(inherited,key)&&(!override||!Object.hasOwn(fromFile,key))?'entorno':Object.hasOwn(fromFile,key)?'.env':'no definido';
  console.log(key, 'origen='+source, Object.hasOwn(inherited,key)&&Object.hasOwn(fromFile,key)&&inherited[key]!==fromFile[key]?'CONFLICTO: entorno y archivo difieren':'');
}
console.log('Modelo efectivo:',describeFairOcrModel(cfg.model),'Respaldo:',describeFairOcrModel(cfg.fallback),'Formato:',cfg.format);
console.log('Configuración del respaldo:',cfg.invalidFallback?'INVALIDA':cfg.duplicateFallback?'DUPLICADO':cfg.migratedFallback?'MIGRADA DE NANO 12B':'OK');
console.log('Clave NVIDIA disponible:',Boolean(env.NVIDIA_API_KEY?.trim()));
if(process.argv.includes('--config-only')) {process.exit(cfg.invalidFallback?1:0);}
if(!env.NVIDIA_API_KEY?.trim()) {console.error('NVIDIA_API_KEY no está disponible.');process.exit(1);}
const omni='nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
const models=process.argv.includes('--omni')?[omni]:[cfg.model,cfg.fallback||omni];
const image={name:'ferias-ocr-demo.png',data:'data:image/png;base64,'+(await readFile(new URL('./ferias-ocr-demo.png',import.meta.url))).toString('base64')};
let failures=0;
for(const model of new Set(models)) {
  const safe=describeFairOcrModel(model);
  console.log(`\n--- Modelo ${safe} ---`);
  const testEnv={...env,FERIAS_OCR_MODEL:model,FERIAS_OCR_FALLBACK_MODEL:'',FERIAS_OCR_RESPONSE_FORMAT:'prompt',FERIAS_OCR_TIMEOUT_MS:'35000'};
  try {
    const result=await createFairCardOcr({env:testEnv}).extract(image);
    const expected=result.email.toLowerCase()==='alex@example.com';
    console.log(`RESULTADO: HTTP correcto; correo ficticio ${expected?'reconocido correctamente':'no reconocido correctamente'}. Campos recuperados: ${Object.values(result).filter(Boolean).length}.`);
    if(!expected) failures++;
  } catch(e) {failures++;console.error('RESULTADO:',e?.code?.startsWith?.('FERIAS_OCR_')?e.code:'ERROR',e?.code?.startsWith?.('FERIAS_OCR_')?e.message:'Fallo inesperado.');}
}
console.log('\nFin del diagnóstico. No se ha registrado ningún cliente ni se ha consultado PostgreSQL.');
process.exitCode=failures?1:0;
