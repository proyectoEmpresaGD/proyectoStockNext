import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { novedades, summarize } from '../scripts/novedades.mjs';
import history from '../src/features/novedades/historial.json' with {type:'json'};

test('Historial único y ordenado por última fecha', () => {
  assert.equal(new Set(history.map(r=>r.v)).size, history.length);
  assert.ok(history.length >= 287);
  assert.ok(history.every((r,i)=>r.text && (!i || r.d <= history[i-1].d)));
});
test('Solo se publica el texto marcado o las áreas reconocidas', () => {
  const change = {date:'2027-01-01',files:['src/pages/FeriasPage.jsx']};
  const rows=summarize([{...change,message:'Versión 4.1\n\nprivado'},
    {...change,message:'v4.1',files:['vacaciones.js']},
    {...change,message:'ajuste privado\nNovedades: Ya puedes filtrar por país.\nprivado'}]);
  assert.equal(rows[1].text,'Cambios en Ferias, Vacaciones');
  assert.equal(rows[0].text,'Ya puedes filtrar por país.');
  assert.equal(rows.length,2);
});
test('Dos subidas reales en un repositorio temporal',async()=>{
  const cwd=process.cwd(), dir=mkdtempSync(join(tmpdir(),'stock-news-'));
  const git=(...args)=>execFileSync('git',['-c','user.name=Test','-c','user.email=test@example.invalid',...args],{encoding:'utf8'}).trim();
  const sha=process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    delete process.env.VERCEL_GIT_COMMIT_SHA;
    const github=process.env.GITHUB_SHA;
    if(github) delete process.env.GITHUB_SHA;
    process.chdir(dir);
    git('init','-q');
    git('commit','--allow-empty','-m','base');
    const start=git('rev-parse','HEAD');
    writeFileSync('stock.js','');
    git('add','stock.js');
    git('commit','-m','version 4.0');
    git('commit','--allow-empty','-m','version 4.1','-m','Novedades: Nuevo filtro');
    const result=await novedades(start);
    assert.deepEqual(result.map(r=>r.text),['Nuevo filtro','Cambios en Stock y lotes']);
    if(github) process.env.GITHUB_SHA=github;
  } finally {
    if(sha) process.env.VERCEL_GIT_COMMIT_SHA=sha;
    process.chdir(cwd);
    rmSync(dir,{recursive:true,force:true});
  }
});
