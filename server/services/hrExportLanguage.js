// Display headings only. Stored values, identifiers, codes, timestamps and hashes remain unchanged.
const headings = Object.freeze({
  'Empleado': 'Colaborador', 'Departamento': 'Departamento', 'Rol': 'Perfil',
  'Inicio': 'Início', 'Fin': 'Fim', 'Días': 'Dias', 'Estado': 'Estado',
  'Origen': 'Origem', 'Excepción': 'Exceção', 'Motivo': 'Motivo',
  'Comentario RRHH': 'Comentário dos RH', 'Fecha': 'Data', 'Actor': 'Responsável',
  'Acción': 'Ação', 'Entidad': 'Entidade', 'Detalle': 'Detalhe',
  'Tipo': 'Tipo', 'Inicio actual': 'Início atual', 'Fin actual': 'Fim atual',
  'Inicio nuevo': 'Novo início', 'Fin nuevo': 'Novo fim', 'Cupo base': 'Dotação base',
  'Ajustes': 'Ajustes', 'Arrastre': 'Saldo transitado', 'Aprobados': 'Aprovados',
  'Pendientes': 'Pendentes', 'Disponibles': 'Disponíveis',
});
export function localizeVacationHeaders(headers, language) {
  return language === 'pt' ? headers.map(h => headings[h] ?? h) : headers;
}
export function localizeVacationRequestStatus(value, language) {
  if (language !== 'pt') return value;
  return ({pendiente:'Pendente', aprobada:'Aprovado', rechazada:'Rejeitado', cancelada:'Cancelado'})[value] ?? value;
}
