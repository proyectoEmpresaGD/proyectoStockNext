import { execFileSync } from 'node:child_process';

const base = '45fd0a27cea212914e151a8076edf68056f0f8b7';
const git = (...args) => execFileSync('git', args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16e6
}).trim();

const areas = [
  [/novedades/i, 'Novedades'], [/vacacion|vacation/i, 'Vacaciones'],
  [/ferias/i, 'Ferias'], [/intrastat/i, 'Intrastat'],
  [/informes|report|analytics|facturac/i, 'Informes y facturación'],
  [/client/i, 'Clientes'], [/stock|lote/i, 'Stock y lotes'],
  [/etiquet|label/i, 'Etiquetas'], [/sga/i, 'Almacén'],
  [/agenda|visita|notas/i, 'Agenda'], [/pedido|pedventa/i, 'Pedidos'],
  [/entradas|recepciones/i, 'Entradas'], [/usuario|perfil|login|auth/i, 'Acceso y usuarios'],
  [/catalog/i, 'Catálogos'], [/jornada|fichaj/i, 'Jornada']
];

export function summarize(commits) {
  const result = new Map();
  for (const { message, date, files = [] } of commits) {
    const v = message.split('\n')[0].match(/^\s*(?:versi[oó]n\s*|v)?(\d+(?:[.,]\d+)*\s*[a-z]?)\b/i)?.[1]
      ?.replace(/\s/g, '').replaceAll(',', '.').toLowerCase();
    // Only the explicitly public line is allowed through, never the subject/body.
    const note = message.match(/^Novedades:[ \t]*(.{1,350})$/im)?.[1].trim();
    const notePt = message.match(/^Novedades-PT:[ \t]*(.{1,350})$/im)?.[1].trim();
    const key = v || date;
    const row = result.get(key) || { v: v || 'Actualización', d: date, notes: new Set(), notesPt: new Set(), areas: new Set() };
    row.d = date;
    if (note) row.notes.add(note);
    if (notePt) row.notesPt.add(notePt);
    for (const [pattern, name] of areas) if (files.some(f => pattern.test(f))) row.areas.add(name);
    result.delete(key);
    result.set(key, row);
  }
  return [...result.values()].reverse().map(({v,d,notes,notesPt,areas}) => ({
    v, d, text: [...notes].join(' · ') || (areas.size ? 'Cambios en ' + [...areas].join(', ') : 'Actualización general de la aplicación'),
    ...(notesPt.size && notesPt.size === notes.size ? { textPt: [...notesPt].join(' · ') } : {})
  }));
}

function localLog(range) {
  const log = git('log','--reverse','--no-merges','--name-only','--format=%x00%cs%x00%B%x00',range);
  const fields = log.split('\0'), rows = [];
  for (let i=1; i+2<fields.length; i+=3) {
    rows.push({date:fields[i], message:fields[i+1], files:fields[i+2].trim().split('\n')});
  }
  return rows;
}

// Shallow deployments may lack the base commit. Read only the pinned public comparison.
async function comparison(head, local) {
  const rows = [];
  for (let page=1; ; page++) {
    const url = 'https://api.github.com/repos/proyectoEmpresaGD/proyectoStockReact/compare/' +
      base + '...' + head + '?per_page=100&page=' + page;
    const response = await fetch(url, {signal: AbortSignal.timeout(10000)});
    if (!response.ok) throw Error('GitHub ' + response.status);
    const data = await response.json();
    if (data.merge_base_commit?.sha !== base) throw Error('Base distinta');
    for (const c of data.commits) {
      if (c.parents.length > 1) continue;
      const date = c.commit.committer.date.slice(0,10);
      rows.push({message:c.commit.message, date, files:local.get(c.sha)});
    }
    if (page*100 >= data.total_commits || !data.commits.length) break;
  }
  return rows;
}

export async function novedades(baseRevision = base) {
  let head = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA;
  try { head ||= git('rev-parse','HEAD'); } catch { /* ZIP sin Git */ }
  if (!/^[a-f0-9]{40}$/.test(head || '') || head === base || head === '605f87ef255a04816ec7e728d91f676fd5341f34') return [];
  try {
    git('merge-base','--is-ancestor',baseRevision,head);
    return summarize(localLog(baseRevision+'..'+head));
  } catch {
    const local = new Map();
    try {
      for (const sha of git('log','-20','--no-merges','--format=%H',head).split('\n')) {
        local.set(sha,git('show','--format=','--name-only',sha).split('\n'));
        if (sha === base) break;
      }
    } catch { /* Build sin .git */ }
    try { return summarize(await comparison(head,local)); }
    catch {
      console.warn('Novedades: GitHub no disponible. Se conserva el historial y los cambios locales recientes.');
      try {
        return summarize(localLog(head).filter(c => c.date >= '2026-12-15' && !/^version 3\.8\.(6\.1[12]|7(\.1)?)$/i.test(c.message.trim())));
      } catch { return []; }
    }
  }
}
