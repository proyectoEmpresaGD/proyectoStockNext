// Display stored system-generated notices in pt-PT. Never update historical records,
// translate employee names or interpret free-text HR comments.
const titles = Object.freeze({
  'Nueva solicitud de vacaciones': 'Novo pedido de férias',
  'Solicitud cancelada por el empleado': 'Pedido cancelado pelo trabalhador',
  'Solicitud de vacaciones aprobada': 'Pedido de férias aprovado',
  'Solicitud de vacaciones rechazada': 'Pedido de férias rejeitado',
  'Solicitud de vacaciones cancelada por RRHH': 'Pedido de férias cancelado pelos RH',
  'Solicitud de vacaciones puesta de nuevo como pendiente': 'Pedido de férias novamente pendente',
  'Tu saldo de vacaciones ha sido ajustado': 'O seu saldo de férias foi ajustado',
  'Se ha corregido un ajuste de vacaciones': 'Foi corrigido um ajuste de férias',
  'Vacaciones registradas por RRHH': 'Férias registadas pelos RH',
  'Solicitud registrada por RRHH': 'Pedido registado pelos RH',
  'Solicitud de cancelación de vacaciones': 'Pedido de cancelamento de férias',
  'Solicitud de cambio de vacaciones': 'Pedido de alteração de férias',
  'Cambio de vacaciones rechazado': 'Alteração de férias rejeitada',
  'Cancelación de vacaciones aprobada': 'Cancelamento de férias aprovado',
  'Cambio de vacaciones aprobado': 'Alteração de férias aprovada',
});
const person = name => name === 'Un empleado' ? 'Um trabalhador' : name;
const status = { aprobada:'aprovado', rechazada:'rejeitado', 'cancelada por RRHH':'cancelado pelos RH', 'puesta de nuevo como pendiente':'colocado novamente como pendente' };
const rules = [
  [/^(.+) ha solicitado (\d+(?:\.\d+)?) (día|días) \((\d{4}-\d{2}-\d{2}) - (\d{4}-\d{2}-\d{2})\)\.$/s, (_, name,n,days,a,b) => `${person(name)} pediu ${n} ${days==='día'?'dia':'dias'} (${a} - ${b}).`],
  [/^(.+) ha cancelado una solicitud pendiente\.$/s, (_,name) => `${person(name)} cancelou um pedido pendente.`],
  [/^Tu solicitud del (\d{4}-\d{2}-\d{2}) al (\d{4}-\d{2}-\d{2}) ha sido (aprobada|rechazada|cancelada por RRHH|puesta de nuevo como pendiente)\.(?: Comentario de RRHH: (.*))?$/s, (_,a,b,state,comment) => `O seu pedido de ${a} a ${b} foi ${status[state]}.${comment===undefined?'':` Comentário dos RH: ${comment}`}`],
  [/^RRHH ha aplicado un ajuste de ([+-]?\d+(?:\.\d+)?) (día|días) en (\d{4})(\.|: .*)$/s, (_,n,days,year,reason) => `Os RH aplicaram um ajuste de ${n} ${days==='día'?'dia':'dias'} em ${year}${reason}`],
  [/^RRHH ha eliminado un ajuste de ([+-]?\d+(?:\.\d+)?) días del ejercicio (\d{4})\.$/, (_,n,year) => `Os RH eliminaram um ajuste de ${n} dias do ano ${year}.`],
  [/^RRHH ha registrado (\d+(?:\.\d+)?) (día|días) del (\d{4}-\d{2}-\d{2}) al (\d{4}-\d{2}-\d{2})(.*)\.$/s, (_,n,days,a,b,reason) => `Os RH registaram ${n} ${days==='día'?'dia':'dias'} de ${a} a ${b}${reason}.`],
  [/^(.+) solicita (cancelar|modificar) unas vacaciones aprobadas\.$/s, (_,name,action) => `${person(name)} pede para ${action==='modificar'?'alterar':'cancelar'} férias aprovadas.`],
  [/^RRHH ha rechazado tu petición de (cancelación|modificación)\.(?: Motivo: (.*))?$/s, (_,action,reason) => `Os RH rejeitaram o seu pedido de ${action==='cancelación'?'cancelamento':'alteração'}.${reason===undefined?'':` Motivo: ${reason}`}`],
  [/^RRHH ha aprobado la cancelación de tus vacaciones\.$/, () => 'Os RH aprovaram o cancelamento das suas férias.'],
  [/^RRHH ha aprobado tus nuevas fechas: (\d{4}-\d{2}-\d{2}) - (\d{4}-\d{2}-\d{2})\.$/, (_,a,b) => `Os RH aprovaram as suas novas datas: ${a} - ${b}.`],
];
export function localizeVacationNotice(language, row) {
  if (language !== 'pt' || !row || !Object.hasOwn(titles, row.titulo)) return row;
  let mensaje = row.mensaje;
  if (typeof mensaje === 'string') {
    for (const [pattern, render] of rules) {
      const match = pattern.exec(mensaje);
      if (match) { mensaje=render(...match); break; }
    }
  }
  return { ...row, titulo: titles[row.titulo], mensaje };
}
