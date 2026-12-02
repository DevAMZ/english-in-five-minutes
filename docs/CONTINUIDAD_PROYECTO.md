# Continuidad de English in Five Minutes

Resumen del chat preparado y actualizado el 1 de diciembre de 2026 para retomar el proyecto en otro chat. La revisión funcional con la cuenta habitual y la última regresión automatizada completa se realizaron el 1 de diciembre, junto con el cierre en commits locales y la preparación de la guía de publicación. Este archivo conserva las decisiones y el estado de trabajo, no una transcripción literal del chat.

## Proyecto y ubicación

- Plataforma personal de cursos de inglés para aprendizaje y portafolio profesional de Alexander.
- Raíz del proyecto: `C:\Users\alexb\Documents\MyPersonalProject`.
- El directorio de trabajo inicial de un chat puede apuntar a otro proyecto. Usar explícitamente esta raíz para trabajar en English in Five Minutes.
- GitHub: cuenta `DevAMZ`, repositorio `english-in-five-minutes`.
- Frontend publicado: https://english-in-five-minutes.netlify.app/.
- API publicado: https://englishinfiveminutes.alwaysdata.net/.
- Portafolio, proyecto separado: https://alex-portfolio-2002.netlify.app/. No modificarlo como parte de este trabajo sin petición del usuario.

## Reglas del usuario

Leer primero `AGENTS.md` en la raíz. Sus reglas siguen vigentes:

- Trabajar y probar en local. No publicar en Netlify, activar builds, hacer comprobaciones contra el sitio publicado, desplegar el API ni modificar Aiven sin petición explícita para esa acción. El usuario detuvo los builds automáticos de English in Five Minutes y de su portafolio y quiere controlar el consumo de créditos.
- No hacer `git push` ni mezclar cambios en `main` por iniciativa propia. No cambiar los planes ni contratar servicios.
- Usar ramas `feature/`, `fix/` o `docs/`; nunca el prefijo `codex/`.
- Conservar cambios existentes y no sobrescribir trabajo ajeno. `AGENTS.md` contiene una modificación previa del usuario que debe preservarse.
- MySQL mediante procedimientos almacenados parametrizados. No introducir consultas SQL de negocio en los servicios. Usar `INT`, no `BIGINT`, para identificadores.
- No modificar migraciones ya aplicadas: cualquier corrección posterior requiere una migración nueva.
- Consultar al usuario antes de añadir validaciones o reglas de negocio nuevas. Las reglas documentadas como aprobadas ya tienen autorización.
- Mantener UTF-8, acentos, buena ortografía y emojis en los textos visibles. Identificadores sin acentos.
- Validaciones con Zod y presentación con MUI; evitar mensajes nativos de validación del navegador.
- Listas con filtros y paginación. No devolver decenas de miles de registros sin límites.
- No imprimir, copiar al chat ni guardar en Git contraseñas, llaves, tokens o archivos `.env`. Este resumen no contiene credenciales.
- Para pruebas, preferir datos temporales y proveedores simulados. No enviar correos reales ni crear cargos reales como parte de una prueba sin autorización específica.

## Arquitectura y configuración

- Monorepo con npm workspaces: `apps/web` y `apps/api`.
- Frontend: React JSX, Vite, React Router y Material UI. Paleta cian actual y pantallas adaptadas a celular.
- Backend: Node.js, Moleculer y gateway REST. Sesión y controles de origen, permisos y límites existentes.
- MySQL local y MySQL remoto en Aiven, con conexión TLS en el entorno remoto y usuario de aplicación limitado a `EXECUTE`.
- Contraseñas con bcrypt; recuperación por correo. Google Identity para inicio de sesión y vinculación, ya probados por el usuario en el sitio publicado.
- Correo actual con Gmail SMTP y contraseña de aplicación. Resend quedó como alternativa opcional; el usuario no quiere comprar un dominio.
- El frontend publicado se conecta al API alojado en Alwaysdata mediante el proxy preparado en Netlify. Los secretos no forman parte del bundle React.
- Configuración local privada en `apps/api/.env`; configuración remota separada en `apps/api/.env.aiven` y archivos ignorados dentro de `.local/`. No asumir que una variable de un entorno corresponde a otro. Comprobar que `DB_HOST` sea de loopback antes de ejecutar migraciones o semillas locales.
- Certificado de Aiven guardado en `.local/certificates/aiven-ca.pem`. No desactivar la validación TLS.

## Funciones existentes

Usuarios, roles de alumno/administrador/superadministrador, login, recuperación de contraseña, perfil, vinculación con Google, catálogo y administración de cursos; horarios, cupos y reservas; pagos sandbox, webhook, resolución administrativa y reembolsos; módulos, lecciones, progreso; evaluaciones; constancias y comprobantes PDF.

### Reservas y pagos

- Apartado de 15 minutos. El alumno puede cancelar un apartado vigente para liberar el lugar.
- Desactivar un horario impide nuevas reservas; conserva las existentes. No cambiar curso ni fechas con apartados o inscripciones comprometidos. Ajustar cupo solo sin bajar de los lugares comprometidos.
- Pago tardío: confirmar únicamente si hay cupo y se cumplen las reglas; de lo contrario, revisión administrativa. Un apartado cancelado, un horario iniciado o reprogramado envían el pago a revisión.
- Openpay personalizado en sandbox. Se mantienen tarjeta, efectivo Paynet y transferencia SPEI. Alipay está oculto con `OPENPAY_ALIPAY_ENABLED=false` debido al fallo de su sandbox. Kueski Pay no se añadió.
- Referencias Paynet/SPEI hasta 24 horas, sin superar el inicio del horario. El apartado sigue siendo de 15 minutos. Reutilizar la referencia pendiente al recargar y no duplicarla al cambiar de método.
- Reembolso automático por API para tarjeta. Otros métodos requieren confirmación de devolución externa; no marcarlos reembolsados sin evidencia.
- Formato del número de tarjeta y longitud por marca; American Express admite código de seguridad de cuatro dígitos y las demás marcas admitidas de tres.
- MSI solo cuando el proveedor confirma crédito y disponibilidad. Código contempla hasta 18 meses; en la cuenta probada se verificaron 3, 6, 9 y 12. La configuración que mostró el usuario era de Jumpseller y no prueba habilitación de 18 meses en la API personalizada. No prometerlos sin verificar.
- El webhook publicado fue registrado y verificado en un trabajo anterior. No volver a registrarlo ni generar operaciones externas para retomar este chat.

### Mis cursos y evaluaciones

- Acceso al contenido condicionado a inscripción válida; progreso persistente por alumno y lección.
- Editor administrativo de evaluaciones y recorrido del alumno. Las reglas completas están en `docs/EVALUACIONES.md` y los contratos en el código.
- Aprobación mínima de 80 %, máximo de tres intentos por curso y reanudación del intento abierto sin gastar otro. El servidor calcula el resultado.
- El 19 de noviembre se cargaron tres evaluaciones de ejemplo, con 15 preguntas en total, en la base local habitual. La semilla es repetible y conserva evaluaciones existentes.
- Se comprobó el recorrido con datos temporales: progreso 0/6, 50 % y 100 %; entrega vacía bloqueada; intento de 60 % no aprobado, siguiente de 80 % aprobado; resultados conservados al recargar. La base temporal y sus cuentas se eliminaron.

## Último trabajo terminado: PDFKit

La petición más reciente de desarrollo fue implementar constancias de finalización y comprobantes de pago con PDFKit, procedimientos almacenados y pruebas, solo en local. Está implementada; no está publicada por esta etapa.

### Reglas de documentos aprobadas

- Emisión con cuenta activa, inscripción confirmada y pagada, al menos una lección publicada, 100 % de las lecciones completadas y evaluación aprobada con 80 % o más.
- Una constancia por alumno y curso, folio aleatorio único. Repeticiones y concurrencia recuperan la misma constancia.
- Se conservan nombre, curso, emisor, primera aprobación, nota, fecha y entorno como datos históricos. Cambios posteriores del perfil o contenido no reescriben el documento ni invalidan por sí solos una constancia ya emitida.
- Una devolución confirmada que elimina la última inscripción válida del mismo curso revoca la constancia. Otra inscripción válida la conserva. Una devolución de otro curso no debe revocarla. La simple revisión o solicitud de reembolso no produce una revocación permanente por el trigger.
- Administración puede revocar con motivo; se conserva historial. Un PDF descargado no puede retirarse del equipo del alumno, por eso el QR refleja la vigencia actual.
- Consulta pública mínima: iniciales, curso, fecha, folio y vigencia. No expone nombre completo, correo, nota ni motivo privado de revocación.
- Comprobante disponible para pago `paid` sin devolución confirmada, con datos obtenidos del servidor y solo últimos cuatro dígitos de tarjeta. Conserva los flujos Paynet/SPEI.
- Envío manual al correo registrado del dueño, máximo de tres solicitudes por documento y día UTC, separadas por cinco minutos. UUID persistente para evitar duplicados. Sin reenvío automático ante SMTP incierto.
- Una aceptación SMTP no garantiza entrega. Fallar el correo no impide descargar el PDF.

### Código y migraciones

- `database/migrations/021_assessments_schema.sql` y `022_assessments_procedures.sql`: evaluaciones.
- `database/migrations/023_documents_schema.sql` y `024_documents_procedures.sql`: constancias, solicitudes de correo, vistas, procedimientos y trigger de devolución.
- Las migraciones hasta `024` están aplicadas en la base local habitual. No editar `021` a `024` para futuros cambios. No se aplicaron estas funciones nuevas a Aiven en esta etapa.
- `apps/api/src/lib/document-pdf.js`: PDFKit, fuentes Noto incrustadas, QR local y diseño. Constancia carta horizontal; comprobante carta vertical con paginación.
- `apps/api/src/services/documents.service.js`, `apps/api/src/validators/documents.js`: API, autorización, PDF y correo.
- `apps/api/src/services/mailer.service.js`: acción protegida para adjuntos; conserva recuperación de contraseña existente. SMTP y Resend admiten el adjunto; transporte de archivos solo para desarrollo.
- `apps/web/src/features/documents/Documents.jsx`: emisión, descarga, correo, consulta privada/pública y administración.
- Integrado en aula, evaluación, comprobantes y menú administrativo; estilos en `apps/web/src/styles/documents.css`.
- `apps/api/scripts/pdf-preview.mjs`: PDF de diseño con datos ficticios; no emite una constancia válida en MySQL.

### Pantallas y API

- Alumno: «Mis cursos» → aula o evaluación → «Emitir mi constancia» → «Ver mi constancia».
- Privada: `/constancias/:folio`. Pública: `/verificar-constancia/:folio`. Administración: `/admin/constancias`.
- Comprobante: «Mi cuenta» → «Mis pagos» → pago → comprobante, con descargar y enviar a mi correo.
- Rutas REST y detalle de reglas en `docs/DOCUMENTOS_PDF.md`. Todas parten de `/api` y usan procedimientos parametrizados.

## Verificaciones registradas y archivos de ejemplo

Regresión del 19 de noviembre: 96 pruebas de backend, 131 de integración y 29 de interfaz, todas aprobadas (256 en total). Se repitieron el 1 de diciembre durante el cierre para Git, con los mismos 256 resultados aprobados y compilación web correcta.

Se comprobó en navegador con una base temporal: emisión, ambas descargas binarias, ambos adjuntos al buzón local, consulta pública, validación MUI del motivo, revocación y cambio de vigencia. Revisión móvil sin desbordamientos ni errores de consola. La base temporal, las cuentas y el servidor de demostración se eliminaron al terminar. No se enviaron correos reales.

PDF renderizados con Poppler e inspeccionados visualmente: acentos, emojis, nombres y títulos extensos, márgenes, alineación, QR y comprobante de dos páginas.

- `output/pdf/constancia-ejemplo.pdf` y `output/pdf/comprobante-ejemplo.pdf`: diseños con datos ficticios. Sus folios y QR son de muestra, no constancias registradas.
- `.local/previews/documentos-panel.jpg`: panel móvil con datos temporales y prueba de revocación.
- `.local/previews/documentos-comprobante.jpg`: comprobante móvil y confirmación de correo local.
- Logs: `.local/verification/documents-unit-all.log`, `documents-integration-regression.log` y `documents-web-all.log`.
- Un log anterior `documents-integration-all.log` contiene un fallo de preparación del nuevo test; fue corregido y la regresión final `documents-integration-regression.log` terminó con 131/131. No confundir ambos resultados.
- `output/pdf/`, `tmp/pdfs/` y `.local/` están ignorados en Git.

## Estado de Git tras el cierre local

Rama: `feature/course-assessments`. El usuario autorizó guardar los cambios en commits locales y preparar los pasos de publicación, dejando el panel académico para después. La implementación, pruebas, semillas y PDF se guardaron en el commit `719a436` (`feat: add course assessments and PDF certificates and receipts`); la guía y el contexto se guardan en el commit de documentación siguiente. Consulta `git log -2 --oneline` para ver ambas revisiones.

No se hizo push, merge a `main`, migración en Aiven, conexión SSH a Alwaysdata ni publicación en Netlify durante este cierre. El usuario debe ejecutar los pasos de `docs/PUBLICAR_EVALUACIONES_PDF.md` cuando quiera publicar. Revisar `git status` al retomar: no asumir que los archivos nuevos posteriores a este cierre son descartables.

La guía especifica respaldo de Aiven, migraciones pendientes hasta `024`, paquete del API que incluye `shared/`, instalación de PDFKit y fuentes con el lockfile, activación de una nueva carpeta en Alwaysdata, reinicio y una publicación controlada de Netlify. Las evaluaciones de ejemplo y los datos de prueba locales no se copian automáticamente: el contenido remoto se crea desde su editor. No ejecutar la suite `test:integration:aiven`, porque las pruebas nuevas requieren MySQL local.

Se comprobó un paquete aislado creado desde Git: instalación offline de las dependencias del API sin desarrollo, importación del backend y `shared/assessments.mjs`, y generación de PDF ficticios con heap de 128 MB. Esta comprobación fue local, no en Linux ni en el alojamiento. Logs del cierre en `.local/verification/release-unit-2026-12-01.log`, `release-integration-2026-12-01.log`, `release-web-2026-12-01.log` y `release-build-2026-12-01.log`. El escaneo de los archivos preparados para commit no encontró valores de credenciales de los entornos privados.

## Revisión posterior con la cuenta habitual

El 1 de diciembre de 2026 el usuario inició sesión en el navegador integrado y autorizó preparar el recorrido de prueba con su cuenta local y el nombre que hiciera falta. Se conservó «Administrador Principal». La cuenta inicialmente no tenía reservas, pagos ni inscripciones y el único horario era pasado.

Se creó el horario de «Tu primer paso en inglés» para el 3 de diciembre, de 18:00 a 19:00, Ciudad de México, con diez lugares. Reserva número 3; una operación de $1,299.00 MXN simulados se confirmó en Openpay sandbox con su tarjeta pública de prueba y simulador 3D Secure. No hubo dinero real. No se alteraron estados por SQL para completar esta revisión.

Se completaron las seis lecciones de ejemplo desde la interfaz y la primera evaluación obtuvo 100 %. Se comprobó el bloqueo de la constancia antes de aprobar. Se emitió una sola constancia vigente a nombre de «Administrador Principal», folio `e5d31f9d41612117687b83afec13b2808f2bc9b429ca9285eea0295ad9cd57f0`. La consulta pública muestra iniciales «A. P.». No revocar esta constancia para repetir las pruebas sin petición del usuario.

Ambos PDF se descargaron y se inspeccionaron después de renderizarlos. Se probaron ambos adjuntos con `MAIL_TRANSPORT=file`, sin enviar Gmail ni cambiar `.env`; coinciden byte por byte con las descargas. Copias en `output/pdf/constancia-cuenta-local-2026-12-01.pdf` y `output/pdf/comprobante-cuenta-local-2026-12-01.pdf`. Captura en `.local/previews/constancia-cuenta-local-2026-12-01.jpg`.

El registro detallado está al final de `docs/DOCUMENTOS_PDF.md`. Los datos de esta prueba permanecen en la base local y la constancia quedó abierta en el navegador para el usuario. El API se inició con correo a archivos solo en el proceso; al reiniciarlo normalmente utilizará la configuración de `.env`, por lo que hay que comprobar el transporte antes de volver a probar envíos. No se publicó ni se hicieron commits o push. No se repitió la suite completa porque la revisión solo creó datos de prueba mediante la interfaz, sin cambios de código.

## Comandos locales

Ejecutarlos desde la raíz del proyecto y comprobar antes que se usa la configuración local. Un servidor visto en el chat anterior puede haber dejado de ejecutarse.

```powershell
npm run dev
npm test
npm run test:integration:local
npm run test:web
npm run build
npm run pdf:preview
```

Frontend habitual: http://127.0.0.1:5173/. API habitual: http://127.0.0.1:3400/. `npm run build` compila localmente, no publica. `npm run db:setup` aplica migraciones y solo debe ejecutarse para esta tarea con host MySQL de loopback. No volver a ejecutar semillas o setup simplemente por retomar el chat si no son necesarios.

Para una publicación futura, cuando el usuario la solicite expresamente, revisar el proceso documentado y el paquete completo del API: además de `apps/api`, las evaluaciones requieren `shared/assessments.mjs`; PDFKit requiere sus dependencias y las fuentes locales. Proponer un despliegue agrupado y pasos concretos; no publicar automáticamente.

## Cómo retomar

1. Leer `AGENTS.md`, este archivo, `docs/EVALUACIONES.md` y `docs/DOCUMENTOS_PDF.md`.
2. Comprobar raíz, rama y cambios locales; conservarlos. Leer los archivos relevantes antes de hacer modificaciones.
3. Explicar brevemente que evaluaciones y PDF quedaron terminados, probados y guardados en commits locales, pendientes de la publicación manual descrita en `docs/PUBLICAR_EVALUACIONES_PDF.md`. No iniciar esa publicación por retomar este resumen.
4. El recorrido de constancias y comprobantes con la cuenta del usuario ya está completado; no repetir el pago sandbox, emitir otra constancia ni reiniciar el progreso por retomar el chat. Esperar su siguiente objetivo. No hay autorización para una función nueva ni para desplegar por el hecho de leer este resumen.
5. Para requisitos nuevos, proponer primero las validaciones de negocio y obtener su aprobación. Para pruebas de la función ya aprobada, avanzar sin repetir preguntas resueltas.

Documentación complementaria: `docs/MIS_CURSOS_PROGRESO.md`, `docs/HORARIOS_RESERVAS.md`, `docs/METODOS_PAGO_OPENPAY.md`, `docs/RESOLUCIONES_PAGOS.md`, `docs/CORREO_GMAIL.md`, `docs/LOGIN_GOOGLE.md` y las guías de despliegue existentes. Consultarlas según la tarea; las condiciones actuales de planes gratuitos deben verificarse si el usuario vuelve a preguntar por precios o límites, sin prometer gratuidad ilimitada.
