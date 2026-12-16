import test from 'node:test';
import assert from 'node:assert/strict';
import { english, portuguese, normalizeLanguage, translate } from '../src/i18n/translations.js';
import { localeForLanguage, formatUserNumber } from '../src/i18n/locale.js';
import { normalizeFairSubmission, mailHtml } from '../server/services/feriasRules.js';
import {readFileSync} from 'node:fs';
const tokens = s => [...s.matchAll(/\{[A-Za-z_][A-Za-z0-9_]*\}/g)].map(m=>m[0]).sort();
test('all existing interface keys have a nonempty Portuguese entry with identical placeholders',()=>{
 for(const k of Object.keys(english)) {assert.ok(Object.hasOwn(portuguese,k),k);assert.ok(portuguese[k].trim(),k);assert.deepEqual(tokens(portuguese[k]),tokens(k),k);}
});
test('Portuguese is selectable, unsupported languages fall back to Spanish and interpolation survives',()=>{
 assert.equal(normalizeLanguage('pt'),'pt');assert.equal(normalizeLanguage('xx'),'es');assert.equal(normalizeLanguage('toString'),'es');
 assert.equal(translate('pt','Mi perfil'),'O meu perfil');assert.match(translate('pt','Bienvenido, {name}',{name:'Ana'}),/Ana/);assert.equal(translate('pt','ARE00042'),'ARE00042');assert.equal(translate('es','Mi perfil'),'Mi perfil');assert.equal(translate('en','Mi perfil'),'My profile');
});
test('Portuguese uses Portugal locale',()=>{
 assert.equal(localeForLanguage('pt'),'pt-PT');assert.equal(localeForLanguage('en'),'en-GB');assert.equal(localeForLanguage('es'),'es-ES');
 const prev=globalThis.document;try{globalThis.document={documentElement:{lang:'pt'}};assert.equal(formatUserNumber(1234.5,{minimumFractionDigits:2}),new Intl.NumberFormat('pt-PT',{minimumFractionDigits:2}).format(1234.5));}finally{if(prev===undefined)delete globalThis.document;else globalThis.document=prev;}
});
test('Portuguese fair acknowledgement uses escaped data and keeps the selected language',()=>{
 const record=normalizeFairSubmission({requestKey:'b6215429-fda5-4379-80ba-fc358b7136c0',type:'CONTACTO',fair:'Intergift',clientKind:'NUEVO',privacyConfirmed:true,thankYou:true,language:'pt',client:{company:'Example',contact:'<Ana>',email:'ana@example.com'}});
 assert.equal(record.language,'pt');const html=mailHtml(record,false);assert.match(html,/lang="pt-PT"/);assert.match(html,/Agradecemos a sua visita/);assert.match(html,/&lt;Ana&gt;/);assert.ok(!html.includes('<Ana>'));
 assert.match(mailHtml(record,true),/Comunicação|Comunicación interna/);
});
test('account-language migration accepts Portuguese without updating account rows',()=>{
 const sql=readFileSync(new URL('../server/migrations/008_usuario_idioma_portugues.sql',import.meta.url),'utf8');assert.match(sql,/CHECK \(idioma IN \('es', 'en', 'pt'\)\)/);assert.doesNotMatch(sql,/UPDATE\s+public\.usuarios/i);
});
