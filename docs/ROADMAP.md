# Etapas del proyecto

## Primera etapa: identidad, acceso y catálogo

Código disponible: estructura Git, React JSX, Moleculer, SQL versionado, login, recuperación, perfil, roles, usuarios, catálogo, edición de cursos, dashboard inicial y bitácora.

MySQL conectado, migraciones y semillas aplicadas. Aprobadas 23 pruebas unitarias y HTTP y 13 de integración, incluido el recorrido HTTP de autenticación, recuperación y persistencia real. Verificado visualmente el panel con la cuenta personal de superadministrador, los tres cursos de ejemplo, los filtros, el formulario de edición, los usuarios, la bitácora y la sesión al recargar. Esta primera entrega queda verificada; las siguientes funcionalidades continúan en las etapas posteriores.

## Segunda etapa: horarios y reservas

Implementados procedimientos, transacciones por horario, cupos y apartados de 15 minutos, cancelación por el propietario, vencimiento efectivo e historial de precio, título y fechas. El backoffice permite gestionar horarios y consultar reservas; el detalle del curso permite apartar y Mi cuenta muestra el historial y el contador.

Verificadas 28 pruebas unitarias y HTTP y 26 de integración contra MySQL. La prueba de 20 alumnos para tres lugares genera exactamente tres apartados. Migraciones 003, 004 y 005 aplicadas en la base personal. Compilación, formato y revisión de dependencias correctos. La sección pública de horarios fue revisada en el navegador; la revisión visual del backoffice quedó pendiente al detenerse el control de Chrome por no poder verificar su URL. El recorrido completo por HTTP con MySQL sí pasó en una base temporal.

## Tercera etapa: Openpay personalizado

Checkout React, Openpay.js, antifraude, cargos sandbox por API, 3D Secure, consulta del cargo, notificaciones verificadas, idempotencia durable y conciliación. Calcular precios en el servidor y preservar sus valores históricos. Compras del alumno y comprobantes.

Implementado y verificado: migraciones 006–008, checkout propio, retorno 3D Secure, confirmación transaccional de inscripciones, casos en revisión, historial paginado, panel de pagos y comprobantes imprimibles. Aprobadas 35 pruebas unitarias y HTTP y 41 de integración. Completado un pago real de prueba de $1.00 MXN en sandbox con tokenización desde el navegador, simulador bancario y verificación posterior. El webhook está probado localmente con autenticación y consulta del proveedor; su alta real requiere un dominio HTTPS público. Los cobros de producción están bloqueados.

Las resoluciones de revisión y reembolsos totales sandbox ya están implementados con sus reglas aprobadas. Las migraciones 009–011 incorporan historial, reasignación transaccional y devolución durable con conciliación. Suite vigente: 38 pruebas unitarias/HTTP y 54 de integración. Se verificó una devolución total de $1.00 MXN con el proveedor sandbox real. Los contracargos, reembolsos parciales y devoluciones de inscripciones ordinarias confirmadas quedan para reglas posteriores.

Integración Resend añadida para recuperación de contraseña: API HTTPS, idempotencia, reintentos acotados y diagnóstico sin secretos. Suite actualizada: 45 pruebas unitarias/HTTP y 55 de integración. Recuperación completa verificada con MySQL real y proveedor simulado; activación y entrega real pendientes de la clave y el remitente personal o de prueba.

La opción elegida después para publicar el portafolio sin comprar dominio es Gmail por SMTP. Incluye configuración cifrada, remitente coherente con la cuenta, diagnóstico de conexión sin mensajes y errores sanitizados. Suite vigente: 50 pruebas unitarias/HTTP y 56 de integración. El flujo de recuperación se verifica también con SMTP simulado y MySQL real. La cuenta y la contraseña de aplicación ya están configuradas; conexión, cifrado y autenticación reales comprobados. SMTP activo y backend reiniciado. El usuario confirmó la recepción del correo real y el cambio de contraseña desde el enlace. Resend sigue disponible de forma opcional.

## Cuarta etapa: experiencia y publicación

Antes del despliegue se añadió el acceso con Google aprobado por el usuario: registro exclusivo de alumnos, vinculación explícita desde Mi cuenta con contraseña actual, bloqueo de cuentas desactivadas, nombres completos y establecimiento opcional de contraseña por recuperación. Migraciones 012–014 aplicadas, procedimientos verificados y SDK oficial integrado. Suite vigente: 56 pruebas unitarias/HTTP y 67 de integración. Interfaz revisada con Google simulado. El ID personal ya está configurado y el botón oficial carga sin errores. El usuario confirmó la vinculación de su cuenta existente y el inicio de sesión real con Google en local; queda por comprobar el entorno publicado.

Rutas de aprendizaje y progreso, contenido adicional del sitio, indicadores de compras, pruebas de recorridos completos y despliegue. Conectar el repositorio remoto, Netlify para React y alojamiento para Moleculer/MySQL. Verificar SMTP desde el alojamiento del API, HTTPS, cookies, CORS y copias de seguridad. El correo real ya funciona en la instalación local; debe volver a comprobarse desde el entorno publicado.

Corregido el límite de preparación de Google: las recargas reutilizan el desafío vigente del navegador sin gastar intentos adicionales ni renovar su vencimiento. La emisión nueva, el acceso, la vinculación y la comprobación de contraseña mantienen sus controles. Migración 015 aplicada. Suite vigente: 56 pruebas unitarias/HTTP y 69 de integración. Se comprobó que la configuración pública solo entregue enabled/clientId y que ese identificador por sí solo no permita iniciar sesión.

La regla se sustituyó después con aprobación del usuario: las tres operaciones POST de Google comparten un límite técnico de 60 solicitudes por IP y minuto, sin los bloqueos anteriores de cinco solicitudes en quince minutos. Se conserva la protección de cinco contraseñas incorrectas y todas las comprobaciones de identidad. Migración 016 aplicada, backend reiniciado y vinculación real confirmada por el usuario. Suite vigente: 56 pruebas unitarias/HTTP y 72 de integración.

Planes gratuitos de Aiven y Alwaysdata confirmados por el usuario. Preparados entorno remoto separado, carga de certificado CA con verificación de identidad, diagnóstico sin escrituras y comandos de migraciones y pruebas. Suite local: 64 pruebas unitarias/HTTP y 72 de integración; también pasaron las 72 de integración en Aiven MySQL 8.4.11. Base remota con 16 migraciones, usuario limitado a `EXECUTE`, superadministrador y tres cursos publicados. Acceso, dashboard, catálogo y cierre de sesión verificados por HTTP desde Moleculer local contra Aiven. Pendientes el despliegue del API en Alwaysdata y la conexión con Netlify. Consulta [la configuración de Aiven](CONFIGURACION_AIVEN.md).

API preparado en Alwaysdata con acceso SSH cuya huella fue verificada, dependencias Linux y configuración privada sin credenciales administrativas. Conexión a Aiven y autenticación de Gmail correctas desde el alojamiento. Las 64 pruebas unitarias/HTTP pasaron en Node.js 24, y un diagnóstico HTTP interno comprobó el arranque de Moleculer y el catálogo. Pendientes la activación del sitio Node.js en el panel y la conexión con Netlify. Consulta [el estado de Alwaysdata](DESPLIEGUE_ALWAYSDATA.md).

El usuario activó el sitio Node.js en Alwaysdata con `HOST=::`. El API público por HTTPS ya devuelve salud con MySQL conectado y catálogo paginado. También se verificaron login del superadministrador remoto, cookie segura, sesión, dashboard, logout, rechazo de la cookie revocada y de un origen ajeno. Faltan el frontend de Netlify, su configuración de origen y proxy, y los recorridos completos desde el navegador.

Frontend publicado en `https://english-in-five-minutes.netlify.app/` y conectado por proxy firmado a Alwaysdata y Aiven. Configurados APP_URL y WEB_ORIGIN finales; origen de Google autorizado por el usuario. Se verificaron salud, catálogo, autenticación, cookies seguras, permisos y revocación por HTTP desde Netlify, además de la resistencia a cabeceras falsas de IP. Catálogo y botón de Google revisados visualmente; plantilla de recuperación comprobada sin envíos. Pendiente la confirmación manual de Google, correo y pagos sandbox en el navegador del usuario.

No se da por completada una etapa porque su interfaz exista: se comprueba también su persistencia, permisos y manejo de errores.

## Verificación publicada de Openpay completada

El 4 de noviembre de 2026 se registró y verificó el webhook sandbox del API público. Una cuenta ficticia completó una reserva, el checkout personalizado, el simulador 3D Secure y la inscripción confirmada en Aiven desde el sitio de Netlify. Se verificaron el comprobante, la entrega real de una notificación y la idempotencia de notificaciones repetidas con contenido manipulado. La cuenta y el horario ficticios quedaron desactivados, conservando el historial sandbox; las cuentas personales y los precios originales no se modificaron.

La revisión utilizada en esa verificación fue `389ae898e675`. Pasaron 78 pruebas unitarias/HTTP en local y Alwaysdata, 28 de pagos contra MySQL local y la regresión ampliada del webhook contra Aiven. La auditoría de producción conserva cero vulnerabilidades reportadas. Consulta [la evidencia y el alcance exacto de las pruebas](VERIFICACION_OPENPAY_PUBLICADO.md).

## Aula del alumno y progreso

Con las reglas aprobadas por el usuario, se implementaron Mis cursos, aula de lecciones, progreso persistente y administración de módulos y lecciones. Las migraciones 017–018 incorporan acceso derivado de inscripciones y pagos, contenido publicado, transacciones, archivado e historial preservado tras reembolsos. Suite local: 84 pruebas unitarias/HTTP y 82 de integración aprobadas. Consulta [reglas, uso y verificación](MIS_CURSOS_PROGRESO.md).

La revisión `a7158ebe3e01` ya está publicada en Alwaysdata y Netlify. También pasaron las 82 pruebas de integración en Aiven y las 84 unitarias/HTTP en Node.js 24 de Alwaysdata. Se verificaron el API público, el proxy y el bundle nuevo. El siguiente paso de uso es publicar contenido desde Administración → Contenido de cursos; las inscripciones confirmadas pueden acceder desde Mis cursos.

## Métodos de pago, MSI y puntos

Implementados tarjeta, Paynet, SPEI y Alipay, logos oficiales de las cuatro marcas documentadas, detección de crédito/débito desde el token, MSI y puntos condicionados a la respuesta del proveedor. Las referencias conservan el intento activo y su vencimiento; los pagos tardíos siguen las reglas aprobadas. Las devoluciones externas requieren superadministrador y folio de confirmación. Kueski Pay queda excluido.

Migraciones 019–020 aplicadas y 88 pruebas unitarias/HTTP más 90 de integración aprobadas en local; las 90 de integración también pasaron en Aiven. Se verificó la creación real de referencias y planes de 3, 6, 9 y 12 meses en sandbox. El proveedor rechazó 18 meses para la tarjeta probada; se conserva la implementación sin activar ese plazo. Consulta [los métodos y su verificación](METODOS_PAGO_OPENPAY.md).

Publicación completada: API `4aacdca021b2` en Alwaysdata y frontend `2b834ec` en Netlify. Las 88 pruebas unitarias/HTTP pasaron también en Node.js 24 del alojamiento. Se verificaron públicamente el bundle, los logos, MySQL, los cuatro métodos y los controles de sesión y origen. Los pagos de tiendas, bancos y Alipay no se consideran liquidados por generar sus referencias o redirecciones.

Posteriormente, a petición del usuario, se pausó Alipay por el error 502 reproducible en su endpoint sandbox. Se conservan tarjeta, Paynet y SPEI, el historial y la consulta de intentos anteriores. Frontend `ba03aa5` publicado con formato en grupos de cuatro y límite de 16 dígitos, o 15 para American Express. Comprobadas edición, pegado, tokenización real sandbox, cobro simulado con MSI y reutilización de referencias. La configuración pública y el bundle nuevo quedaron verificados después del reinicio; no se modificaron procedimientos ni migraciones.

## Pruebas locales de Paynet y SPEI

El 6 de noviembre de 2026 se añadieron 18 pruebas HTTP de Paynet/SPEI, con cliente Openpay y API reales frente a un servidor simulado en loopback y MySQL local. Verificados duplicados, acceso y progreso, pagos tardíos, cupos concurrentes, revisión, discrepancias y recuperación de fallos y reinicios. Pasaron 54 pruebas de pagos, 108 de integración y 90 unitarias. Se añadieron comandos que rechazan MySQL remoto y peticiones HTTP externas. No se cambiaron servicios ni procedimientos, no se publicaron cambios ni se contactó Netlify; la confirmación externa con Openpay sigue fuera del alcance local. Consulta [la guía reproducible](PRUEBAS_PAGOS_LOCALES.md).
