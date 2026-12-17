# StockReact — Actualización acumulativa, 17/12/2026

## Aplicación

1. Guarda una copia de tu proyecto antes de aplicar el parche.
2. Descomprime este ZIP **en la raíz** de StockReact (la carpeta que contiene `package.json`, `server/` y `src/`).
3. Sustituye los archivos coincidentes respetando las rutas. No borres los demás archivos del proyecto.
4. Si necesitas reconstruir dependencias, ejecuta `npm ci` en la raíz y en `server` utilizando tus dependencias habituales. No hay nuevas dependencias, migraciones SQL ni cambios en variables de entorno.
5. Comprueba las pruebas, ejecuta `npm run build` y reinicia el backend en tu proceso habitual. Este ZIP no efectúa ningún despliegue.

Base analizada: `proyectoStockReact-main.zip`, copia local coincidente en nombre y tamaño con el adjunto (33.527.479 bytes).
SHA-256 de la copia local: AF96C0A8CB6C5E1FFE3FE5BA4FAC265315E13C7E0CC49D8DD8C5CF613046709C.

## Cambios de esta versión

- Ventas dispone del apartado Clientes por defecto, con listado, búsqueda, filtros geográficos, ranking e importe, fichas, historial de compras y facturación, catálogo, disponibilidad de stock y pedidos pendientes sin filtro de representantes ni cartera propia.
- Las series H/HH se consultan igual que Admin dentro de Clientes, salvo denegación individual expresa. No se amplían los permisos de informes, mapas, Ferias, Agenda ni otros módulos; se mantienen las excepciones expresas de acceso y la excepción histórica de DECOANDYOU.
- Ventas es un rol de consulta en Clientes: las operaciones POST de alta, PATCH de edición y DELETE de borrado se rechazan con 403. El permiso de stock POST /client-products es exclusivamente una consulta. Los permisos anteriores de los demás roles permanecen.
- Desde Clientes > ficha > Catálogo, el botón Exportar a Excel descarga el catálogo completo, independientemente de los filtros de pantalla y de la paginación.
- El XLSX contiene seis hojas: Resumen, Arena, Bassari, Flamenco, Harbour y CJM. Resumen incluye referencias, compradas, no compradas y porcentaje por marca/total. Las hojas de marca incluyen tipo, código, descripción, comprado sí/no y stock disponible numérico con dos decimales. Incluye marcas vacías, excluye referencias obsoletas, evita duplicados por marca/código, recoge CARRE GAME como LIBRO de Harbour según la lógica existente y conserva ceros iniciales. El estado comprado se calcula con el mismo permiso de series que la ficha. El stock ausente se muestra como 0, igual que en el catálogo actual. El documento se genera en español, como el Excel existente de pedidos pendientes; los nuevos mensajes de interfaz tienen traducción EN/PT.
- El endpoint de exportación verifica el permiso del módulo y la ficha antes de consultar compras y catálogo; genera el fichero en backend con xlsx-js-style, ya presente, y no cachea los datos.

## Correcciones acumuladas que se conservan

Se cotejó el ZIP base contra los parches locales:
- StockReact_Reservas_Correcciones_20261217.zip: los 18 archivos coincidían byte a byte; se incluyen.
- StockReact_Pedidos_Pendientes_Cambios.zip: cuatro archivos coincidentes; la pestaña JSX está en su revisión posterior.
- StockReact_Pedidos_Pendientes_Colores (1).zip: la pestaña coincide byte a byte y se incluye esa última revisión.

Los cambios de acceso se aplican deliberadamente sobre el controlador de Clientes y los tests de pedidos pendientes; no se toca su cálculo, clasificación de líneas, colores ni exportación previa. La búsqueda transversal de Reservas mantiene su endpoint independiente. No se añadieron reservas automáticas por proformas ni recordatorios por correo.

## Verificación y límites

- PASS: 130/130 pruebas de regresión seleccionadas de Clientes, Reservas, seguridad, refactor, polling y UX.
- PASS: 8/8 pruebas nuevas. Incluyen generación y lectura binaria de XLSX con datos ficticios, seis hojas, ceros iniciales, stock numérico, deduplicación, exclusión de obsoletos, más de 1000 referencias, control de cartera, permiso de series H/HH, denegación de escritura y protección de exportación.
- PASS: comprobación sintáctica Node de JavaScript modificado; parser JSX en los componentes editados; imports de CSS y alcanzables desde las entradas del proyecto; traducciones de los nuevos mensajes ES/EN/PT.
- Suite ampliada: 137/138. Antes de editar el ZIP original, la misma selección tenía 128/130: fallaban dos aserciones estáticas. Una del test de Clientes fue actualizada para comprobar la firma actual getById({ codclien, client = pool }) y la URL codificada sin cambiar la lógica. Sigue fallando la comprobación preexistente ajena al cambio "Entradas conserva albaranes, filtro por fecha, stock y notificaciones" (espera aria-label literal que el código ya localiza); no se modificó Entradas.
- NOT RUN: compilación completa de Vite y lint completo. La instalación offline del lockfile no pudo resolver dependencias cacheadas (ENOTCACHED), y el workspace no permite vincular las dependencias instaladas fuera (EPERM). Las comprobaciones de sintaxis/imports sí se ejecutaron.
- NOT RUN: prueba contra Neon/ERP real ni prueba visual en navegador autenticado. No se utilizaron datos de producción, no se cambió la base de datos ni se desplegó. Se recomienda probar con un usuario Ventas y uno Comercial en el entorno de pruebas antes de subir la versión.

## Comandos de pruebas (desde la raíz)

```powershell
node --test --test-reporter=tap tests/clients/ventasCatalogExport.test.js
node --test --test-reporter=tap tests/clients/*.test.js tests/reservas/*.test.js tests/security/accessRegression.test.js tests/security/routeAccess.test.js tests/security/phase1CPermissions.test.js tests/refactor/reservasDomain.test.js tests/performance/phase3Polling.test.js tests/ux/phase4eDialogs.test.mjs tests/ux/phase5fReservas.test.mjs
node scripts/checkStyleImports.cjs
node scripts/checkReachableImports.cjs
npm run build
```

En la prueba manual: inicia sesión como Ventas, entra en Clientes, busca un cliente de otro representante, abre Información, Pedidos pendientes, Historial de compras y Catálogo. Exporta sin elegir marca ni tipo, abre las seis hojas del Excel y verifica comprados/no comprados contra la ficha. Repite con Comercial y comprueba que no puede abrir un cliente fuera de su cartera. Mantén un permiso individual de denegación si corresponde. Comprueba también una reserva manual y los colores servido/pendiente de los pedidos.

El archivo PRUEBAS_CLIENTES_VENTAS_20261217.txt contiene la salida TAP de la selección que pasó 130/130.
