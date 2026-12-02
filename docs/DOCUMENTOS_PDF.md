# Constancias y comprobantes con PDFKit

Trabajo local. No se publica en Netlify, Alwaysdata ni Aiven y las pruebas no envían correos reales.

## Contrato

Todas las rutas siguientes parten de `/api`. Las escrituras usan la sesión y el origen autorizado existentes. Los datos y permisos se comprueban mediante procedimientos almacenados; ningún importe, nombre, nota ni destinatario llega del cliente para generar un documento.

| Método y ruta                                             | Uso                                                                                     |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `GET /learning/courses/:courseId/certificate`             | Disponibilidad y constancia propia, si existe.                                          |
| `POST /learning/courses/:courseId/certificate`            | Emitir o recuperar la misma constancia. Cuerpo `{}`.                                    |
| `GET /certificates/:folio`                                | Metadatos privados para su dueño o administración.                                      |
| `GET /certificates/:folio/pdf`                            | PDF privado de una constancia vigente.                                                  |
| `POST /certificates/:folio/email`                         | Enviar al correo registrado del dueño autenticado. Cuerpo `{requestId}` UUID.           |
| `GET /public/certificates/:folio`                         | Consulta pública del QR: iniciales, curso, fecha y vigencia.                            |
| `GET /admin/certificates?search=&status=&page=1&limit=20` | Administración paginada.                                                                |
| `POST /admin/certificates/:folio/revoke`                  | Revocación administrativa con `{reason}`.                                               |
| `GET /payments/:orderId/receipt/pdf`                      | PDF del comprobante de pago, para el dueño o administración.                            |
| `POST /payments/:orderId/receipt/email`                   | Enviar el comprobante al correo registrado del dueño autenticado. Cuerpo `{requestId}`. |

## Reglas aprobadas

- Cuenta activa, inscripción confirmada y pagada, todas las lecciones publicadas completadas (al menos una) y un intento aprobado con 80 % o más.
- Una constancia por alumno y curso. Se conservan nombre, curso, emisor, primer intento aprobado, calificación, fecha y entorno. Las ediciones posteriores no cambian esos datos.
- Añadir contenido no invalida una constancia emitida. El acceso vigente y la revocación sí se comprueban al descargar o enviar.
- Una devolución confirmada que elimina la última inscripción válida revoca la constancia; otra inscripción válida del mismo curso conserva su vigencia. Administración puede revocar con motivo. No se elimina el historial.
- Los PDF ya descargados no se borran del equipo del alumno. El QR consulta la vigencia actual; no revela correo, calificación ni motivo privado de revocación.
- Comprobante: estado `paid`, sin devolución confirmada, datos de pago guardados en el servidor y únicamente los últimos cuatro dígitos de tarjeta. Las instrucciones de Paynet y SPEI conservan su flujo actual.
- Correo: acción manual, únicamente al correo registrado, tres envíos por documento y día UTC y al menos cinco minutos entre solicitudes nuevas. Un mismo `requestId` se procesa una sola vez y no consume otro envío.
- SMTP aceptado no significa entregado. Una respuesta incierta no produce reenvío automático; se conserva como pendiente o no confirmada. El PDF sigue disponible si falla el correo.

## Diseño y verificación

PDFKit se utiliza en Node.js. Constancia en carta horizontal, comprobante en carta vertical, tipografía incrustada y paleta de la aplicación. El contenido procede exclusivamente de los procedimientos y los recursos gráficos son locales. Las descargas son privadas y sin caché compartida.

Las pruebas cubren requisitos, propiedad, roles, revocación, concurrencia, datos históricos, privacidad pública, límites de correo, fallos SMTP y contenido de los adjuntos. Los PDF de muestra se renderizan para revisar acentos, nombres largos, alineación, márgenes y paginación.

## Resultado local · 19 de noviembre de 2026

- Migraciones `023` y `024` aplicadas únicamente al MySQL local; conexión comprobada con el usuario de aplicación limitado a `EXECUTE`.
- Backend: 96 pruebas unitarias y HTTP aprobadas. Integración local: 131 aprobadas. Interfaz: 29 aprobadas. Compilación web correcta.
- Navegador: emisión, descarga de ambos PDF, envío al buzón local, consulta pública, validación del motivo y revocación comprobados con una base temporal que se eliminó al terminar. Las pantallas nuevas también se revisaron en celular.
- Se comprobó que una devolución no revoque constancias de otro curso, que veinte solicitudes simultáneas no dupliquen emisión o correo y que una respuesta SMTP perdida no provoque reenvíos automáticos.
- Constancia y comprobante renderizados con Poppler e inspeccionados visualmente, incluidos nombres extensos, acentos, emojis y un comprobante de dos páginas.
- No se enviaron correos reales ni se modificaron Netlify, Alwaysdata o Aiven.

Para repetir las comprobaciones: `npm test`, `npm run test:integration:local`, `npm run test:web` y `npm run build`. `npm run pdf:preview` regenera los dos PDF de diseño con datos ficticios en `output/pdf/`; no crea una constancia válida en MySQL. Sus folios y QR son de muestra.

En la aplicación, el alumno puede emitir su constancia desde el aula o la evaluación del curso, y abrir su comprobante desde «Mi cuenta» → «Mis pagos». Administración dispone de «Constancias» para consultar y revocar. El envío de documentos es manual y utiliza el transporte de correo configurado; las pruebas sustituyen ese transporte por archivos locales o SMTP simulado.

## Prueba con la cuenta habitual · 1 de diciembre de 2026

El usuario autorizó preparar el recorrido con su cuenta local y un nombre de prueba. Se conservó «Administrador Principal», sin modificar el perfil. Se utilizó el navegador y el flujo normal de la aplicación; no se forzaron pagos, notas ni permisos mediante SQL.

- Se creó un horario de «Tu primer paso en inglés» para el 3 de diciembre de 2026, de 18:00 a 19:00, Ciudad de México, con diez lugares. La reserva de la cuenta es la número 3.
- Una sola operación con tarjeta pública de prueba fue confirmada por Openpay sandbox, incluido su simulador 3D Secure. Importe simulado: $1,299.00 MXN. Orden: `eifm_948e881b5ea40fe9f9fc5d5d45127352`. No hubo cobro de dinero real.
- El curso se habilitó con progreso inicial de 0/6. Se completaron las seis lecciones como parte del recorrido de prueba y la primera evaluación obtuvo 100 % (cinco aciertos de cinco). La constancia estuvo bloqueada antes de completar estos requisitos.
- Se emitió una constancia vigente con folio `e5d31f9d41612117687b83afec13b2808f2bc9b429ca9285eea0295ad9cd57f0`. Aparece una sola vez en el panel administrativo. No se revocó esta constancia de la cuenta habitual.
- La consulta pública mostró «A. P.», curso, fecha y vigencia, sin nombre completo ni calificación. Su URL y QR corresponden al entorno local.
- Ambos PDF se descargaron desde los botones de la aplicación. Se renderizaron con Poppler y se inspeccionaron visualmente: constancia carta horizontal y comprobante carta vertical, una página cada uno, sin recortes ni problemas con acentos.
- Se probó «Enviar a mi correo» una vez por documento con el API iniciado usando `MAIL_TRANSPORT=file`. Los dos adjuntos guardados en `.local/mail/` son PDF válidos y coinciden byte por byte con las descargas. No se enviaron mensajes por Gmail y no se cambió `.env`.
- La pantalla de la constancia quedó abierta para el usuario, sin errores de consola. Captura en `.local/previews/constancia-cuenta-local-2026-12-01.jpg`; copias de los documentos en `output/pdf/constancia-cuenta-local-2026-12-01.pdf` y `output/pdf/comprobante-cuenta-local-2026-12-01.pdf`.

La inscripción, el progreso, el intento y la constancia de prueba permanecen en la base local para revisarlos. Esta comprobación no cambió código, migraciones ni los entornos publicados, y no ejecutó builds, commits o push. Las 256 pruebas automatizadas de la sección anterior son el registro del 19 de noviembre; esta revisión fue del recorrido real en navegador.
