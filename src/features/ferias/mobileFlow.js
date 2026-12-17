// Shared client validation, used before moving to articles and before submitting.
export const FAIR_MOBILE_QUERY = '(max-width: 767px)';
export function fairCustomerError({registrarName,hasAssignedRepresentative,origin='FERIA',edition=new Date().getFullYear(),fair,kind,clientCode,client,validClientEmail,privacy}) {
  if(!registrarName)return 'No se puede identificar al usuario conectado. Vuelve a iniciar sesión.';
  if(kind==='NUEVO'&&!hasAssignedRepresentative)return 'Tu usuario no tiene representante comercial asignado. Solicita al administrador que lo configure antes de registrar clientes nuevos.';
  if(origin==='FERIA'&&(fair.trim().length<3||fair.trim()==='__other__'||!Number.isInteger(Number(edition))||Number(edition)<1900||Number(edition)>2200))return 'Indica en qué feria se realizó el contacto.';
  if(kind==='EXISTENTE'&&!clientCode)return 'Selecciona un cliente de los resultados del buscador.';
  if(kind==='NUEVO'&&(client.company.trim().length<2||client.contact.trim().length<2))return 'Completa la empresa y la persona de contacto.';
  if(kind==='NUEVO'&&!client.email.trim()&&!client.phone.trim()&&!client.mobile.trim())return 'Indica al menos un correo, teléfono o móvil.';
  if(client.email.trim()&&!validClientEmail)return 'Revisa el correo electrónico del cliente.';
  if(kind==='NUEVO'&&!privacy)return 'Confirma que el cliente facilitó sus datos para esta gestión.';
  return '';
}
