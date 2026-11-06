# Verificación del proyecto

## Revisión de pantallas en celular — 6 de noviembre de 2026

Revisados con cuentas y MySQL temporales: vista general del panel, cursos, horarios, contenido, reservas, pagos, usuarios y bitácora; portada, catálogo, detalle de curso, registro, acceso, recuperación, restablecimiento, perfil, Mis cursos, aula, checkout, detalle de pago y comprobante. Comprobación a 320 y 390 px, orientación horizontal de 740 × 390 y escritorio a 1280 px, con los datos de demostración. Las tablas conservan su desplazamiento dentro del panel; no se observó desbordamiento horizontal de la página.

El menú administrativo utiliza ahora un `Drawer` temporal de MUI en celular, con cierre dentro del panel, fondo de bloqueo, Escape, restauración de foco y desplazamiento vertical. Se cierra al navegar o cambiar entre móvil y escritorio. La barra lateral permanente de escritorio se conserva. Ajustados encabezados, espacios de formularios y filtros, límites de paneles y textos largos. Revisados los diálogos de cursos, módulos, lecciones, horarios, calendario y acceso de usuarios a 320 px.

Pasaron 15 pruebas de interfaz, incluidas dos nuevas de cierre, foco y navegación del menú; compilación y formato aprobados. Evidencias locales en `.local/verification/responsive-browser.json`, `responsive-tests.log`, `responsive-build.log` y capturas seleccionadas `.local/previews/responsive-admin-final.png`, `responsive-admin-menu.png`, `responsive-course-dialog.png` y `responsive-classroom.png`. Sin modificaciones de procedimientos, migraciones, permisos de usuarios personales ni publicaciones en Netlify. El entorno temporal se eliminó al terminar.

## Menú móvil sin superposición — 6 de noviembre de 2026

Corregido el desplegable público para ocupar una fila propia dentro de la cabecera, sin posición absoluta ni desplazamiento superior fijo. Al abrirlo, la portada queda debajo del menú. Se conservan el botón de cierre, los enlaces y el cierre al navegar; los enlaces tienen fondo opaco y espacios de pulsación de al menos 44 px de altura.

Comprobados apertura, cierre y navegación al catálogo en local. Revisión a 390, 675, 800 y 1024 px: menú separado del contenido, sin desbordamiento horizontal y navegación de escritorio conservada. Compilación y formato aprobados. Evidencias privadas: `.local/previews/mobile-navigation-fixed.png`, `.local/verification/mobile-navigation-browser.json` y `mobile-navigation-build.log`. Sin cambios de lógica de negocio ni publicaciones en Netlify.

## Revisión visual del checkout MUI en local — 6 de noviembre de 2026

Comprobados en navegador con MySQL temporal: tarjeta, Paynet y SPEI visibles y Alipay oculto; errores de obligatoriedad y formato junto a los campos sin validación nativa; tarjeta en grupos de cuatro y límites de 16 dígitos o 15 para American Express; CVV de tres o cuatro dígitos según la marca. American Express con tres dígitos se rechazó y con cuatro superó esa comprobación. Crédito mostró 3, 6, 9 y 12 MSI; débito mostró una sola exhibición. La tokenización utilizó Openpay sandbox y el cargo se simuló en el adaptador local: la inscripción se confirmó a tres MSI mediante los procedimientos existentes.

Paynet y SPEI generaron instrucciones simuladas, conservaron sus referencias al recargar y permanecieron pendientes sin confirmar la inscripción. El código de barras real de Paynet no se validó en este recorrido: la referencia y su URL eran ficticias. No se crearon cargos externos ni se hicieron depósitos o transferencias.

Se corrigieron dos detalles visuales: las etiquetas de los campos permanecen flotantes para evitar superponerse a valores formateados o autocompletados, y el pie de página vuelve a tener fondo oscuro con texto claro. Revisión móvil a 390 px sin desplazamiento horizontal. Pasaron las 13 pruebas de interfaz, la compilación y el formato. Evidencias privadas en `.local/verification/checkout-mui-browser.json`, `checkout-mui-review-tests.log`, `checkout-mui-review-build.log` y `.local/previews/checkout-mui-*.png`.

Sin cambios en el API, sus validaciones, procedimientos o migraciones. No se contactó Netlify ni se publicaron cambios. Las cuentas y bases temporales se eliminaron al terminar.

## Paleta cian, Material UI y errores de formulario — 6 de noviembre de 2026

Tema con los cinco colores del PDF, superficies claras y texto oscuro. Migrados los controles de los formularios a MUI, los calendarios a MUI X Community con Luxon y español, y el progreso a `LinearProgress`. Los formularios usan `noValidate` y Zod para mostrar errores accesibles sin burbujas nativas; conservan las restricciones existentes y la validación del servidor. Se mantienen el envío por `FormData`, el formato del número de tarjeta y el CVV de tres o cuatro dígitos. Pantallas y calendario con carga bajo demanda.

Pasaron 13 pruebas de interfaz, 90 pruebas unitarias/HTTP del API y 54 pruebas de pagos con MySQL local y procedimientos reales. La suite de interfaz comprueba obligatoriedad, correo, longitudes, importes, selectores, confirmación de devolución externa, formato local de fechas, vinculación con Google sin contraseña, formato de tarjeta, CVV de American Express, tokenización simulada, MSI, puntos, débito y solicitudes Paynet/SPEI con Alipay oculto. Compilación aprobada y auditoría de dependencias de producción sin vulnerabilidades reportadas.

La revisión con cuentas y base MySQL temporales comprobó creación de un curso con acentos y emoji, creación y edición de un horario mediante calendario y selectores, conservación de la hora de Ciudad de México, acceso al aula, guardado de progreso y navegación móvil. Evidencias locales en `.local/verification/mui-*.log` y `.local/previews/`, excluidas de Git. Guía: [Diseño con Material UI](DISENO_MUI.md).

No se cambiaron servicios, procedimientos, migraciones ni credenciales. No se contactó Netlify ni se publicaron cambios.

## Paynet y SPEI en local — 6 de noviembre de 2026

Pasaron 54 pruebas de pagos, incluidas 18 nuevas de Paynet/SPEI por HTTP, y 90 pruebas unitarias/HTTP. Los recorridos nuevos ejecutan Moleculer y los procedimientos reales en bases MySQL temporales; un servidor HTTP en loopback representa a Openpay. Se usa el cliente HTTP del proyecto, con un adaptador exclusivo de pruebas y credenciales ficticias. La confirmación de estos casos no representa un depósito o una transferencia bancaria real.

La regresión completa con los cinco archivos de integración pasó con 108 pruebas y cero fallos. Formato y comprobación de diferencias aprobados. El diagnóstico final encontró cero bases y cero cuentas temporales `eifm_test_<identificador>` restantes. Resultados locales en `.local/verification/paynet-spei-unit.log`, `paynet-spei-local-all.log`, `paynet-spei-regression-local.log` y `paynet-spei-cleanup.json`, fuera de Git.

Comprobados para ambos métodos: referencia pendiente sin acceso; webhook autenticado que consulta al proveedor e ignora los datos manipulados del cuerpo; veinte notificaciones concurrentes con una sola confirmación; acceso al aula y progreso persistente; pago tardío con cupo; revisión sin desplazar al otro alumno cuando no hay cupo; dos pagos para el último lugar; reserva cancelada y horario reprogramado o iniciado; diferencias de importe, moneda o método; respuesta perdida después de crear la referencia; reinicio del broker sin otro POST; y respuesta HTTP 503/HTML sin confirmación prematura.

Los comandos `npm run test:payments:local` y `npm run test:integration:local` exigen MySQL local y bloquean peticiones HTTP externas y redirecciones. Dos pruebas unitarias comprobaron este bloqueo; también se verificó que una configuración MySQL remota se rechace antes de iniciar los tests. Guía: [Pruebas locales de Paynet y SPEI](PRUEBAS_PAGOS_LOCALES.md).

Este trabajo no modifica servicios productivos, procedimientos, migraciones, variables personales ni el frontend. No se contactó Netlify, no se publicaron cambios ni se subieron ramas a GitHub. Las bases y cuentas temporales se eliminan al terminar cada suite; las publicaciones y pruebas con Openpay externo siguen pendientes de una petición expresa del usuario.

## CVV según la tarjeta — 4 de noviembre de 2026

Frontend `f80f2a5` publicado y bundle `/assets/index-LIiazYeL.js` comprobado en Netlify. El código de seguridad exige tres dígitos para las tarjetas ordinarias admitidas y cuatro para American Express. Comprobados en el navegador: rechazo de códigos incompletos, límite al escribir y pegar, eliminación de letras y separadores, prefijos American Express 34/37, y limpieza del código al cambiar entre longitudes. La validación nativa bloqueó el envío de American Express con tres dígitos. Visa con tres dígitos se tokenizó en Openpay sandbox real y mantuvo las opciones MSI. El CVV se mantuvo oculto en la interfaz y no se incluyó en los resultados de diagnóstico.

Compilación y formato aprobados. API directo y proxy de Netlify con MySQL y catálogo correctos; tarjeta, Paynet y SPEI permanecen activos y Alipay pausado. La cuenta y base temporales se eliminaron al terminar. No se modificaron el API, sus variables ni los procedimientos, y no se requirió reiniciar Alwaysdata. No se iniciaron cargos externos.

## Campo de tarjeta y pausa de Alipay — 4 de noviembre de 2026

Publicado el frontend `ba03aa5` y comprobado el bundle `/assets/index-C5fGFsbu.js`. Alipay quedó desactivado en los entornos local y remoto mediante `OPENPAY_ALIPAY_ENABLED=false`; se comprobó que las demás variables no cambiaron. El usuario reinició Alwaysdata y la verificación pública directa y por Netlify devolvió MySQL conectado, catálogo y únicamente tarjeta, Paynet y SPEI. El API conserva su revisión `4aacdca021b2`; no se cambiaron servicios, procedimientos ni migraciones.

La revisión visual con MySQL temporal comprobó grupos de cuatro, límite de 16 dígitos para Visa/Mastercard y de 15 para American Express, bloqueo de un dígito adicional, pegado con letras y guiones, y borrado en ambos sentidos junto a los espacios. La tarjeta de crédito ficticia se tokenizó con Openpay sandbox real y completó un cargo simulado con tres MSI. Las referencias Paynet y SPEI conservaron orden y datos al repetir y consultar. El API rechazó un intento nuevo de Alipay sin crear una orden. En intentos anteriores se ocultó su continuación, conservando «Consultar estado»; la continuación bancaria de tarjeta permaneció visible.

Compilación y formato correctos. Las cuentas y bases temporales de ambos arranques de revisión se eliminaron; no se hicieron cobros externos ni se usó la cuenta personal. Estas verificaciones fueron específicas del formulario y su configuración; las suites de 88/90 de la entrega anterior se documentan por separado abajo.

## Métodos de pago y MSI — 4 de noviembre de 2026

Pasaron 88 pruebas unitarias/HTTP y 90 de integración en MySQL local; las mismas 90 de integración pasaron en Aiven. Migraciones 019–020 aplicadas en ambas bases, sin cambiar las anteriores. Se comprobaron referencias concurrentes e idempotentes, límites de vigencia, rechazo de cambios de método, pagos tardíos, cupos, permisos, inyección SQL, planes MSI, puntos y registro de devolución externa con evidencia.

La revisión visual con cuentas y MySQL temporales comprobó los cuatro métodos, logos originales, preparación de crédito y débito, selector de plazos, referencias persistentes, impresión, redirección Alipay y devolución externa con folio. SPEI se revisó también en móvil sin desbordamiento horizontal. Los cobros de esa revisión fueron simulados; la tokenización y clasificación de crédito/débito consultaron Openpay sandbox real. El entorno temporal se eliminó al finalizar.

Contra el proveedor real se crearon referencias Paynet/SPEI y una continuación Alipay, con HTTP 200. Los planes de 3, 6, 9 y 12 meses generaron cargos pendientes de 3D Secure. El plazo de 18 meses fue rechazado como no configurado, aunque el usuario lo habilitó en Configuraciones del portal sandbox. Solo se activan 3, 6, 9 y 12 en esta entrega. No se liquidaron esos cargos ni se hicieron pagos reales. Consulta [el alcance y la configuración](METODOS_PAGO_OPENPAY.md).

API `4aacdca021b2` activo en Alwaysdata tras el reinicio confirmado; frontend `2b834ec` publicado en Netlify. Las 88 pruebas unitarias/HTTP también pasaron en Node.js 24 del alojamiento. La comprobación pública verificó el bundle `/assets/index-E4jjTOns.js`, los cuatro logos, salud con MySQL, catálogo, cuatro métodos sandbox, autenticación de las rutas nuevas y rechazo de origen ajeno. Sin acceso a la cuenta personal, cargos ni correos durante ese diagnóstico público.

## Mis cursos y progreso — 4 de noviembre de 2026

Pasaron 84 pruebas unitarias/HTTP en local y 82 de integración contra MySQL local; las mismas 82 de integración pasaron contra Aiven MySQL 8.4.11 en bases temporales. Las migraciones nuevas 017–018 se aplicaron después en las bases personal local y remota; ambas conexiones con la cuenta limitada pasaron el diagnóstico. No se cambiaron las migraciones anteriores, las contraseñas ni las semillas.

Revisión visual con MySQL temporal: alumno, aula, progreso al marcar/desmarcar, persistencia al recargar, creación de módulos y lecciones, publicación validada, borradores y vista previa administrativa. Alumno y panel se revisaron también a 390 píxeles, sin desbordamiento horizontal. Los datos y cuentas de prueba se eliminaron. Compilación y formato aprobados; auditoría de dependencias de producción: cero vulnerabilidades reportadas. Detalles en [Mis cursos y progreso](MIS_CURSOS_PROGRESO.md).

Publicación de `a7158ebe3e01` completada en Alwaysdata y Netlify. Las 84 pruebas unitarias/HTTP también pasaron en Node.js 24 del alojamiento. Comprobados públicamente el bundle nuevo, MySQL conectado, catálogo, rutas nuevas protegidas, rechazo de origen ajeno y continuidad de la configuración sandbox. El navegador redirige Mis cursos al login sin sesión. El recorrido autenticado se comprobó con las cuentas del entorno temporal, sin utilizar la cuenta personal en la comprobación pública.

Después se cargaron seis módulos y dieciocho lecciones de ejemplo en cada entorno, local y Aiven. Se verificaron mediante procedimientos el contenido completo, los títulos, los estados y el orden. Una segunda carga reconoció todos los elementos y creó cero duplicados. El usuario eligió crear por su cuenta el horario para la inscripción sandbox; la carga de contenido no creó pagos ni inscripciones. Detalles en [la guía del contenido de ejemplo](MIS_CURSOS_PROGRESO.md#contenido-de-ejemplo-cargado).

Fecha: 30 de octubre de 2026.

| Comprobación                     | Resultado                                                                                                |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm test`                       | 28 pruebas aprobadas, incluidas las validaciones de horarios y reservas                                  |
| `npm run build`                  | Compilación correcta; advertencias no bloqueantes de las directivas de React Router al empaquetar la SPA |
| `npm audit --audit-level=high`   | 0 vulnerabilidades conocidas reportadas                                                                  |
| Inicio de Moleculer              | Correcto, en 127.0.0.1:3400                                                                              |
| Respuesta del frontend           | HTTP 200 en 127.0.0.1:5173                                                                               |
| Navegación de escritorio y móvil | Inicio, catálogo, login, registro y recuperación revisados                                               |
| Panel sin sesión                 | Redirige al login                                                                                        |
| Generación de correo local       | Verificada sin SMTP ni destinatarios reales                                                              |
| `.env` y buzón fuera de Git      | Comprobado mediante git check-ignore                                                                     |
| Servidor confirmado en Workbench | MySQL 8.0.46, usuario root@localhost; versión compatible                                                 |
| `npm run db:setup`               | Migraciones 001 y 002 aplicadas; cuenta de aplicación creada con EXECUTE                                 |
| `npm run db:check`               | Conexión y ejecución de procedimientos correctas con el usuario de la aplicación                         |
| `npm run test:integration`       | 26 pruebas aprobadas contra MySQL real en bases temporales independientes                                |
| `npm run db:seed`                | Superadministrador personal y tres cursos de ejemplo creados correctamente                               |
| Acceso con la cuenta personal    | Login y sesión persistente al recargar verificados en el navegador                                       |
| Panel con datos reales           | 3 cursos publicados, 1 administrador, 0 alumnos y 0 borradores                                           |
| Pantallas administrativas        | Cursos, filtro, formulario de edición, usuarios y bitácora revisados                                     |
| Panel en móvil                   | Navegación mediante menú y tablas sin desbordamiento horizontal de la página                             |
| Catálogo público con semillas    | Tres cursos visibles con títulos, descripciones, precios y acentos correctos                             |

Las pruebas verifican validaciones, llamadas parametrizadas, restricciones del repositorio y controles HTTP. La integración ejecutó los procedimientos contra MySQL 8.0.46 y comprobó las cargas de inyección SQL incluidas en la suite. Esto acredita los escenarios probados, sin constituir una auditoría completa de seguridad.

Se corrigió un fallo en el repositorio: un procedimiento sin SELECT devuelve un ResultSetHeader de MySQL, no una lista de resultados. Ahora se normaliza como una lista vacía y cuenta con una prueba de regresión.

Los escenarios de integración aprobados incluyen:

- Cuenta de aplicación con permiso EXECUTE y sin lectura directa de tablas.
- Cargas de inyección en autenticación, búsquedas y contenido; preservación de las tablas y de los valores como texto.
- Unicode, acentos, emojis y hashes bcrypt.
- Alta, publicación y actualización de cursos; rechazo de precios inválidos.
- Paginación, roles, dashboard y auditoría.
- Protección del último superadministrador y revocación de sesiones al cambiar permisos.
- Límites de intentos persistidos en MySQL.
- Enlaces de recuperación de un solo uso e invalidación del enlace anterior.
- Consumo simultáneo del mismo token desde dos conexiones: solo una operación se completa.
- Recorrido HTTP con persistencia real: registro, login, sesión, perfil, logout, correo local, recuperación, revocación de sesiones y acceso con la nueva contraseña.

La base y la cuenta temporales de la prueba se eliminan al finalizar. Las credenciales permanecen en `.env`, excluido de Git. El correo de prueba se guarda localmente y se elimina al terminar; no se envían mensajes a destinatarios reales.

Se ejecutaron las semillas con las credenciales personales configuradas en `.env`. La revisión visual confirmó el acceso como superadministrador, la persistencia de la sesión al recargar, los indicadores iniciales y las pantallas de cursos, usuarios y bitácora. El filtro de cursos encontró el curso de entrevistas y su formulario mostró correctamente los datos guardados. La revisión no modificó cursos ni permisos personales.

La bitácora inicial está vacía porque no se han realizado cambios administrativos en esta base. Los cursos de ejemplo también aparecen en el sitio público. La captura del dashboard se conserva localmente en `.local/previews/panel-admin.jpg`, fuera de Git y sin contraseñas.

## Segunda etapa: horarios, cupos y reservas

Migraciones 003, 004 y 005 aplicadas sin modificar las migraciones previas. La cuenta de aplicación conserva EXECUTE como acceso a los datos. Compilación y formato correctos; la auditoría de dependencias reportó cero vulnerabilidades conocidas.

Comprobaciones nuevas contra MySQL real:

- Veinte solicitudes simultáneas para tres lugares: tres apartados y diecisiete rechazos por falta de cupo.
- Reintentos del mismo alumno sin reservas duplicadas ni ampliación del vencimiento.
- Cancelación por el propietario y liberación inmediata de cupo; reserva y cancelación concurrentes.
- Apartados vencidos excluidos del cupo sin depender de una tarea programada.
- Fechas futuras, fin posterior al inicio, cupos positivos, duplicados y permisos.
- Protección de fechas y cupo con reservas vigentes o inscripciones confirmadas.
- Conservación histórica de precio, título y fechas incluso tras reprogramar un horario cuya reserva fue cancelada.
- Filtros, paginación, propiedad de los datos e inyección SQL.
- Recorrido HTTP: crear horario, consultar disponibilidad, apartar, listar y cancelar.

La sección pública del detalle de curso muestra los horarios y su estado vacío sin errores del navegador. La prueba visual del backoffice y los botones de reserva quedó pendiente: la herramienta de control de Chrome se detuvo al no poder identificar con certeza la URL de la ventana. No se crearon horarios de demostración ni apartados en la base personal durante esa revisión. Las pruebas automatizadas utilizaron recursos temporales que se eliminaron al finalizar.

En esta segunda etapa todavía no se procesaban cobros; la integración se verificó en la etapa siguiente.

## Tercera etapa: checkout personalizado Openpay sandbox

Aplicadas las migraciones 006, 007 y 008 en la base personal. Todas las operaciones de pagos del API pasan por procedimientos preparados y la cuenta de ejecución conserva permiso EXECUTE. Se preserva también el identificador original del curso para detectar cambios después del vencimiento.

Suite completa aprobada: **35 pruebas unitarias y HTTP + 41 pruebas de integración = 76**. La suite habitual usa MySQL real y un proveedor simulado para controlar escenarios de fallo; no realiza cargos externos.

Casos nuevos comprobados:

- Veinte inicios simultáneos crean una orden; ocho solicitudes HTTP simultáneas envían un único cargo al proveedor.
- Veinte confirmaciones repetidas generan una inscripción y un solo evento de pago en la bitácora.
- Pago tardío con cupo: inscripción confirmada. Sin cupo: revisión sin desplazar a otro alumno.
- Dos pagos tardíos concurrentes para un lugar: una confirmación y una revisión.
- Pagos posteriores a cancelación, inicio o cambio de curso/fechas: revisión. Desactivar conserva el derecho del apartado existente.
- Diferencias de importe o moneda y referencias ajenas no confirman inscripciones.
- Rechazo explícito con posibilidad de un nuevo intento. Eventos atrasados no reactivan intentos fallidos.
- Timeout y reinicio de Moleculer: se reutiliza la orden y se concilia sin repetir el cargo.
- Webhook sin Origin pero con Basic válido: se consulta a Openpay y se ignoran importe, orden y estado manipulados del cuerpo. Basic inválido no consulta al proveedor.
- Código de verificación guardado y visible únicamente para superadministradores.
- Permisos, propiedad, paginación, inyección SQL, acceso exclusivamente mediante procedimientos y exclusión de datos de tarjeta de las respuestas propias.

Prueba adicional con el **proveedor sandbox real**: sus credenciales respondieron HTTP 200. Se inició una sesión con una cuenta ficticia en una base temporal, se completó el formulario propio con una tarjeta pública de prueba, se generó el dispositivo antifraude, Openpay creó un cargo de **$1.00 MXN** y devolvió `charge_pending`. El simulador 3D Secure regresó al sitio; la consulta autenticada obtuvo `completed`, la orden quedó `paid` y MySQL confirmó la reserva. No se cobraron fondos reales ni se utilizó la cuenta personal del alumno/administrador para este recorrido.

La revisión visual comprobó el checkout de escritorio y móvil sin desbordamiento horizontal, el pago confirmado, su comprobante, el historial del alumno y los filtros del panel administrativo. Las capturas se conservan en `.local/previews/checkout-openpay.png`, `.local/previews/checkout-openpay-mobile.png`, `.local/previews/pago-confirmado-sandbox.png` y `.local/previews/panel-pagos-sandbox.png`, excluidas de Git. El comprobante permite abrir el diálogo de impresión del navegador; no se generó una factura fiscal.

El receptor de webhook está implementado y probado localmente. No se registró un webhook real ni se abrió un túnel: Openpay requiere un dominio HTTPS accesible públicamente. En local se utiliza «Consultar estado». Los pagos en revisión conservan su motivo para seguimiento; las devoluciones y resoluciones manuales quedan pendientes de reglas aprobadas.

## Resoluciones de revisiones y devoluciones totales sandbox

Implementadas las reglas aprobadas: reasignar a otro horario futuro del mismo curso con cupo, devolver el total únicamente por un superadministrador, exigir motivo y guardar actor/fechas con una resolución única por pago. Migraciones 009–011 aplicadas en la base personal; `db:check` confirmó el acceso mediante EXECUTE. Los servicios mantienen exclusivamente CALL preparados.

Verificación automatizada vigente: **38 pruebas unitarias y HTTP + 54 de integración = 92**. La suite completa pasó con 53 casos de integración; se añadió y ejecutó además el caso específico de conciliación de una devolución ya realizada, que pasó sin enviar ningún POST adicional. Compilación React y comprobación de formato correctas.

Casos de esta etapa:

- Veinte repeticiones de una reasignación: una inscripción, un evento de auditoría y el mismo identificador de resolución.
- Veinte revisiones para tres lugares: tres inscripciones y diecisiete rechazos por falta de cupo.
- Protección de curso original, horario futuro/activo, reserva duplicada, pago verificado, importe/moneda y motivo obligatorio, incluidos espacios, saltos de línea y tabulaciones.
- Reasignación y devolución concurrentes: una sola resolución gana.
- Veinte solicitudes de devolución: una operación durable; ocho solicitudes HTTP envían un único POST al proveedor.
- Devolución parcial, moneda distinta o identificador ajeno: la operación no se completa.
- Timeout y reinicio de Moleculer: consulta del proveedor y finalización sin repetir el POST.
- Webhook que inventa un reembolso: no modifica el resultado hasta que la consulta autenticada obtiene evidencia de devolución completa.
- Una devolución ya aplicada por Openpay se concilia con cero solicitudes nuevas de devolución.
- Permisos de administrador/superadministrador, origen, confirmación explícita, campos manipulados, UTF-8/emojis e inyección SQL en motivos conservados como valores.

La revisión visual utilizó una cuenta ficticia y una base temporal. Se comprobó el selector de horarios y su motivo, el diálogo de devolución y el filtro «Reembolsado». Se devolvió el **cargo sandbox real de $1.00 MXN** creado en la etapa anterior. Openpay respondió con `refund.status=completed`, importe 1 y moneda MXN; la base temporal quedó con pago `refunded` y resolución `completed`, incluyendo responsable, motivo y referencia del proveedor. El resultado persistió al recargar. No se utilizaron la cuenta personal ni fondos reales para la prueba.

Las evidencias se conservan fuera de Git en `.local/previews/reasignacion-horario.png`, `.local/previews/reembolso-confirmado-sandbox.png` y `.local/previews/panel-reembolsos-sandbox.png`. La reasignación completa está verificada por HTTP con proveedor simulado y MySQL real; su selector también fue comprobado visualmente. El reembolso completo se verificó además con el proveedor sandbox real. Los recursos temporales se eliminan al cerrar la revisión; el cargo y su devolución permanecen en el historial sandbox de Openpay.

Los resultados inciertos quedan en verificación y requieren conciliación o seguimiento con Openpay. No se ofrecen reenvíos automáticos ni confirmaciones manuales sin evidencia. Esta etapa resuelve revisiones; devoluciones de inscripciones ordinarias ya confirmadas, contracargos y reembolsos parciales siguen fuera de alcance.

## Correo de recuperación con Resend

Integración lista en código y documentada con la API oficial. Se conserva el flujo de recuperación mediante los procedimientos existentes, la plantilla UTF-8 en español, el token de un solo uso, su vigencia de 20 minutos y la revocación de sesiones. No fueron necesarias migraciones SQL ni dependencias nuevas.

Suite vigente: **45 pruebas unitarias y HTTP + 55 de integración = 100**. Las pruebas verifican el contrato HTTP de Resend con un proveedor simulado: Bearer, payload HTML/texto, hash del token como referencia, cuerpos idénticos en reintentos, timeout, 5xx, límites cortos/largos, cuotas, credenciales rechazadas y respuestas incompletas. Se verificó que los errores no expongan claves, destinatarios ni mensajes privados y que no haya una alternativa silenciosa al buzón local cuando Resend está seleccionado.

El recorrido HTTP con MySQL real y Resend simulado completó registro, login, recuperación, extracción del token del mensaje capturado únicamente por el test, consumo del enlace, revocación de la sesión anterior, acceso con la contraseña nueva y rechazo del enlace reutilizado. Una dirección inexistente no envió correo y un rechazo del proveedor mantuvo la misma respuesta pública genérica. Los recursos temporales se eliminaron al finalizar y la suite no hizo envíos externos.

Se preparó `RESEND_API_KEY` vacío en el `.env` local. Mientras faltan la clave y la elección del remitente personal o de prueba, la instalación conserva su transporte anterior. La conexión y entrega real con Resend quedan pendientes de esa configuración; las pruebas de esta etapa no enviaron correos externos.

`npm run mail:check` valida la configuración local sin mostrar la clave ni enviar mensajes. La guía `CORREO_RESEND.md` explica cómo crear una clave de envío, probar con `onboarding@resend.dev` para el correo de la propia cuenta y verificar después un dominio propio.

## Gmail sin dominio propio

La opción elegida para el portafolio es Gmail por SMTP cifrado, con una contraseña de aplicación almacenada únicamente en el `.env` del backend. Resend conserva su integración como alternativa opcional. No hubo cambios en las migraciones ni en los procedimientos de recuperación.

Suite vigente: **50 pruebas unitarias y HTTP + 56 de integración = 106**. Se verificaron configuración de Gmail, remitente derivado de la cuenta, contraseña con espacios de agrupación, TLS/STARTTLS, errores sanitizados y ausencia de reenvíos automáticos tras resultados inciertos. La comprobación `mail:verify` se probó con un servidor SMTP en loopback: autenticación correcta y rechazo de credenciales, sin enviar mensajes.

El recorrido HTTP con MySQL temporal y SMTP simulado completó registro, login, correo HTML/texto UTF-8 con acentos, recuperación con token almacenado como hash, revocación de sesiones, acceso con la contraseña nueva y rechazo del enlace reutilizado. Las direcciones inexistentes no generaron mensajes y los rechazos SMTP conservaron la respuesta pública genérica. Se aislaron los contadores de las pruebas HTTP entre proveedores para respetar los límites reales de recuperación del producto. Todas las pruebas pasan; las bases y cuentas temporales se eliminaron al finalizar.

La conexión real a Gmail, el cifrado y la autenticación con las credenciales guardadas por el usuario se comprobaron satisfactoriamente, sin enviar mensajes durante ese diagnóstico. Se activó `MAIL_TRANSPORT=smtp` en el `.env` local y se reinició el backend; el API respondió HTTP 200. Posteriormente, el usuario solicitó una recuperación desde la aplicación y confirmó que recibió el correo real y pudo cambiar la contraseña. La recepción y el cambio quedan verificados por esa confirmación del usuario; no se afirma que esta comprobación manual haya incluido todos los casos cubiertos por la suite automatizada.

Compilación de React correcta. La guía [Gmail y Netlify](CORREO_GMAIL.md) detalla la configuración local, los secretos del backend y APP_URL/WEB_ORIGIN al publicar. El despliegue todavía requiere alojamiento para Moleculer y MySQL y comprobar SMTP saliente en ese alojamiento.

## Acceso y vinculación con Google

Suite vigente: **56 pruebas unitarias y HTTP + 67 de integración = 123**. Se incorporó google-auth-library y las migraciones 012–014. Estas migraciones ya están aplicadas en la base personal; la cuenta de ejecución conserva permiso EXECUTE y db:check pasa. No se crearon identidades de Google en cuentas personales ni se modificaron sus contraseñas durante las pruebas.

Las pruebas de identidad utilizan firmas RSA reales con claves temporales y certificados simulados. Verifican firma incorrecta, emisor, audiencia, vencimiento, correo verificado, nonce, sub como texto, nombres con acentos y mensajes sin el JWT. El modo sin cliente configurado conserva el login existente y rechaza las acciones de Google sin consultar al proveedor.

Con MySQL real en bases temporales se verificaron registro sin contraseña, rol de alumno, sesión HttpOnly, acceso posterior por sub sin sobrescribir el correo local, vinculación del superadministrador con contraseña actual y permisos intactos, rechazo de correos distintos, identidad única por usuario, rechazo de vinculación entre dos usuarios, aislamiento por navegador y propósito, vencimiento, consumo único y solicitudes con origen incorrecto. Las pruebas cubren entradas SQL, privilegios enviados por el cliente, límites de intentos, registro concurrente y consumo simultáneo del mismo desafío.

También se comprobó que una contraseña cambiada o sesión revocada invalide una vinculación pendiente, que las cuentas desactivadas no puedan entrar por Google y que una cuenta nueva pueda establecer contraseña por el correo local conservando ambos accesos. Los archivos de correo y las bases/cuentas temporales se eliminaron al terminar; no se enviaron mensajes externos.

La suite completa previa de reservas, pagos, reembolsos y correo pasó junto con las pruebas iniciales de Google; los casos añadidos después y la revisión del orden de bloqueos se verificaron con las suites afectadas. Compilación y formato correctos. Se conserva el funcionamiento de Gmail; sus credenciales no se cambiaron.

Revisión del navegador: login personal sin Google configurado, sin errores de consola; registro con nombres faltantes, navegación a Mi cuenta y vinculación confirmada en una vista aislada con API y Google simulados, sin errores de React. La captura de esa prueba es `.local/previews/google-link-simulated.png`; no representa una autorización real de Google. La vista de pruebas no usa la base personal.

GOOGLE_CLIENT_ID ya contiene el ID público proporcionado por el usuario en el `.env` local. Se reinició el backend y `/api/auth/google/config` confirmó el cliente configurado y enabled=true. Se comprobó en el navegador el botón oficial «Continuar con Google» cargado desde accounts.google.com, sin errores ni advertencias de consola. La captura está en `.local/previews/google-login-real-client.png`, con los campos vacíos. El identificador se conserva en el `.env` excluido de Git.

Después de configurar el cliente, el usuario confirmó que vinculó su cuenta existente y pudo iniciar sesión con Google. La vinculación y el acceso reales en local quedan verificados por esa confirmación del usuario, además de las pruebas automatizadas y la revisión visual descritas. Esta comprobación manual no sustituye todos los casos de la suite ni demuestra el funcionamiento en otros navegadores o en el futuro entorno publicado. El despliegue de Netlify y su configuración de orígenes siguen pendientes.

## Recargas del login y configuración pública de Google

Se diagnosticó un bloqueo indebido: la preparación automática del botón consumía la cuota aunque no se hubiera intentado autenticar. El contador local mostró 31 solicitudes de preparación y solo una de acceso. La corrección recupera el desafío vigente del navegador y comparte las peticiones en curso del frontend. No se aumentaron ni eliminaron los límites de emisión, verificación, vinculación o contraseña.

Migración 015 aplicada y db:check correcto. Suite vigente: **56 pruebas unitarias y HTTP + 69 de integración = 125**, todas aprobadas. La regresión HTTP con MySQL repite doce preparaciones con la misma cookie: conserva nonce, registra una sola emisión, no renueva cookie ni vencimiento, completa el acceso y rechaza reutilizarlo. Un desafío vencido se reemplaza por otro y cambia la cookie. Continúan pasando las pruebas de cuotas, firma, audiencia, CSRF, vinculación, cuentas desactivadas, concurrencia, correo, reservas, pagos y reembolsos.

Se verificó que `/auth/google/config` devuelve exactamente enabled y clientId; no devuelve secretos del servidor. Presentar únicamente ese clientId no inicia sesión. La visibilidad del identificador está prevista por OAuth y por el SDK de Google; no constituye una filtración de contraseñas o del secreto del cliente.

Revisión del navegador: doce recargas consecutivas sin el aviso de solicitudes; el contador de emisiones local quedó en dos, incluyendo la carga inicial y la secuencia rápida de navegación. El botón oficial volvió a mostrarse. Google también registró «The given origin is not allowed for the given client ID» en el navegador de revisión. El usuario confirmó que el origen exacto ya estaba autorizado y no se modificó la consola de Google. No se ha confirmado que ese aviso afecte a su Chrome habitual, donde anteriormente confirmó el acceso real. Este aviso del proveedor es independiente del límite corregido y del carácter público del clientId. Captura sin datos personales: `.local/previews/google-reload-fixed.png`.

## Política aprobada de tráfico de Google y vinculación real

Se sustituyeron los tres contadores de cinco solicitudes por quince minutos de preparación, acceso y vinculación. Ahora las tres operaciones POST comparten **60 solicitudes por IP en una ventana de un minuto**, mediante el nuevo procedimiento sp_google_request_limit. El contador y su resultado se obtienen dentro de una transacción. El rechazo informa los segundos restantes mediante el mensaje en español y Retry-After. La protección de cinco contraseñas incorrectas permanece vigente.

Migración 016 aplicada en la base personal, db:check correcto y backend reiniciado. Los contadores antiguos permanecieron en la tabla y ya no se consultan. La revisión local encontró el contador anterior en diez solicitudes y ninguna cuenta pendiente bloqueada por fallos de contraseña. No se borraron fallos ni se modificaron contraseñas o identidades para superar la validación. Después de aplicar el cambio, el usuario confirmó que pudo vincular su cuenta real sin el bloqueo.

Suite vigente: **56 pruebas unitarias y HTTP + 72 de integración = 128**, todas aprobadas. Las regresiones con MySQL temporal cubren contadores antiguos saturados en 99, ocho preparaciones con contraseña correcta, vinculación posterior y siete accesos válidos con la identidad vinculada. También comprueban que cinco contraseñas incorrectas bloqueen una sexta confirmación, aun con el presupuesto técnico disponible.

La prueba HTTP combina solicitudes de las tres operaciones hasta 60 y comprueba el rechazo de la 61, Retry-After, mensaje correcto, disponibilidad de la configuración GET y recuperación al vencer la ventana. La prueba concurrente al procedimiento admite exactamente 60 de 80 solicitudes, rechaza las otras 20, mantiene el contador dentro de INT, aísla los contadores de IP diferentes, renueva la ventana y rechaza entradas SQL. Continúan pasando las pruebas de firma, audiencia, caducidad, nonce, sesión, CSRF, roles, duplicados, correo, reservas, pagos y reembolsos. Compilación y formato correctos.

## Preparación de la conexión a Aiven

El usuario mostró los planes gratuitos de Aiven MySQL 8.4 y Alwaysdata. Se añadió una selección explícita de archivo de entorno, sin recurrir al `.env` local cuando falla el archivo seleccionado. La configuración MySQL admite CA en PEM, validación de confianza e identidad y TLS 1.2 o posterior. Una CA ausente, vacía o dañada detiene la carga cuando está configurada.

Se prepararon `.env.aiven` privado, plantilla sin secretos y comandos separados de diagnóstico, migración, comprobación, semillas y pruebas. El diagnóstico administrativo consulta la versión y el estado TLS sin modificar datos. Las cuentas temporales de integración respetan `DB_ACCOUNT_HOST`, conservando `localhost` en local y admitiendo `%` para el servicio remoto.

Suite local: **64 pruebas unitarias y HTTP + 72 de integración = 136**, todas aprobadas contra MySQL 8.0.46. Las ocho nuevas pruebas cubren aislamiento del entorno, fallo sin alternativa local, prioridad de variables, contraseñas citadas y carga segura de CA. También se ejecutaron las **72 pruebas de integración en Aiven MySQL 8.4.11**, todas aprobadas, en bases temporales independientes.

Conexión remota administrativa con TLS activo. Aplicadas las 16 migraciones y las semillas, y verificado `db:check:aiven` con la cuenta de ejecución. La base remota tiene un superadministrador activo y tres cursos publicados. Se comprobó que el usuario de aplicación reciba `ER_TABLEACCESS_DENIED_ERROR` al consultar `users` directamente.

Recorrido adicional con una instancia temporal local de Moleculer conectada a la base real de Aiven: inicio de sesión del superadministrador recién creado, dashboard, catálogo con acentos y cierre de sesión, todos correctos por HTTP. La sesión se revocó y la instancia se cerró. No se enviaron correos ni se hicieron cargos reales durante esta comprobación. El `.env` local, las cuentas locales y las migraciones existentes se conservaron. Alwaysdata y Netlify siguen pendientes de despliegue y verificación.

## Compatibilidad del API en Alwaysdata

Se verificó la huella ED25519 del servidor contra el panel y se accedió por la clave exclusiva del proyecto. Se subió el código 36d5619 a una carpeta privada, se instalaron 125 paquetes del API desde el archivo de bloqueo y se preparó una configuración de ejecución sin credenciales administrativas ni semillas. Los archivos privados tienen permisos restringidos y están fuera de `www`.

Las **64 pruebas unitarias y HTTP pasaron en Alwaysdata con Node.js 24.22.1**, de forma secuencial y con proveedores simulados. El diagnóstico real de MySQL desde el alojamiento pasó con la cuenta limitada y TLS. Gmail también aceptó la conexión cifrada y la autenticación desde Alwaysdata; no se envió ningún correo.

Una instancia temporal de Moleculer en modo producción comprobó por HTTP interno la salud de Aiven, el catálogo paginado con acentos, el rechazo del panel sin sesión y de un origen ajeno, y la configuración pública de Google. La instancia se cerró al terminar. La instalación ocupa 53 MB; el diagnóstico conjunto registró aproximadamente 123 MB de RSS. No es una prueba de carga.

El comando de arranque definitivo también se ejecutó con HOST de loopback y un puerto de prueba: el endpoint de salud confirmó MySQL conectado. La instancia se cerró mediante SIGTERM. Todavía falta configurar el supervisor del sitio con la dirección y el puerto asignados por Alwaysdata.

Pendientes la activación del sitio Node.js en el panel, la URL final de Netlify, el proxy y los recorridos públicos de sesión, Google, recuperación y pagos. La conectividad SMTP autenticada no sustituye la prueba de entrega con el enlace final. Detalles en [el despliegue de Alwaysdata](DESPLIEGUE_ALWAYSDATA.md).

## API público de Alwaysdata

El usuario guardó el sitio 1095314 como Node.js 24, con el comando preparado y `HOST=::`. El API responde por HTTPS en `englishinfiveminutes.alwaysdata.net`. Salud: HTTP 200 con MySQL conectado; catálogo: HTTP 200, dos registros al pedir `limit=2` y total de tres cursos; dashboard sin sesión: HTTP 401.

Recorrido con el superadministrador remoto por HTTPS: login HTTP 200, cookie `__Host-eifm_session` con HttpOnly, Secure y Path=/; sesión y dashboard HTTP 200; logout HTTP 200 y rechazo HTTP 401 al reutilizar la cookie revocada. La configuración de Google entregó exactamente enabled/clientId y un POST con origen ajeno fue rechazado con HTTP 403. No se imprimieron contraseñas ni cookies, y la sesión de comprobación quedó revocada.

Continúan pendientes Netlify, los orígenes definitivos, la identificación fiable de IP detrás de los proxies y las pruebas desde el navegador del frontend, incluida la entrega de correos con enlaces finales, Google real y Openpay sandbox desde ese origen.

## Preparación del proxy de Netlify

Añadida una reescritura `/api/*` al API de Alwaysdata antes de la ruta general de React, con firma de Netlify mediante un secreto privado. El gateway verifica HS256 con jose, emisor, vencimiento, sitio y contexto antes de usar la IP enviada por Netlify. Las cabeceras sin firma conservan la IP del socket; las firmas inválidas se rechazan sin mostrar tokens. Los límites y los procedimientos almacenados existentes no se modificaron.

Suite local: **71 pruebas unitarias y HTTP + 72 de integración = 143**, todas aprobadas. Las siete pruebas nuevas cubren firmas válidas y falsas, otras claves y algoritmos, emisor, sitio, contexto, vencimiento, IP inválida y propagación real de la IP a una acción del gateway. Compilación de React y formato correctos. Se revisaron los 20 commits previos sin detectar credenciales del entorno ni patrones de claves privadas.

La firma real de Netlify y los recorridos desde su dominio todavía requieren comprobación con el proyecto publicado y su URL definitiva. Consulta [el despliegue de Netlify](DESPLIEGUE_NETLIFY.md).

Repositorio privado creado en DevAMZ y rama main subida. El API se actualizó a ca54efb y pasaron las 71 pruebas unitarias/HTTP en Alwaysdata con Node.js 24. El usuario reinició el sitio; por HTTPS público se comprobó HTTP 200 para acceso directo y una firma válida generada durante el diagnóstico, y HTTP 403 para una firma falsa. Se mantiene pendiente la firma real de Netlify y el origen final del frontend.

## Netlify conectado al API real

El usuario publicó `https://english-in-five-minutes.netlify.app/`. Se actualizaron únicamente APP_URL y WEB_ORIGIN de la configuración privada remota y su copia privada local. El usuario reinició el sitio de Alwaysdata y confirmó que añadió el origen a Google Cloud. El `.env` local de desarrollo se conservó.

Pasaron las comprobaciones HTTP a través del proxy real de Netlify: salud con MySQL conectado, catálogo paginado, configuración pública de Google, login del superadministrador remoto, cookie HttpOnly/Secure, sesión, dashboard, logout y rechazo de la cookie revocada. El dashboard anónimo devuelve 401 y un POST con origen ajeno, 403. Las rutas de React se entregan correctamente al recargar.

Se enviaron dos preparaciones de Google con IP falsas en las cabeceras del cliente y se comprobó que no generaran contadores para esas IP: Netlify sustituyó las cabeceras. Solo se consultaron los dos hashes de prueba, sin registrar la IP real, tokens ni cookies.

La revisión visual mostró los tres cursos, sus precios y acentos, el formulario de acceso y el botón oficial de Google. La plantilla de recuperación se renderizó con transporte simulado: enlace al frontend final correcto, sin enviar correo ni cambiar contraseñas. La configuración de Openpay devuelve sandbox sin clave privada. Se revisaron el HTML y los recursos JS/CSS publicados sin encontrar credenciales del entorno.

Se observó un 502 transitorio inmediatamente después del reinicio; las siguientes comprobaciones directas y mediante Netlify pasaron. Los recorridos reales de Google, entrega de correo, reservas y pagos sandbox desde el navegador del usuario continúan pendientes. Las comprobaciones de esta etapa no hicieron cargos ni reembolsos. Captura sin credenciales en `.local/previews/netlify-login-connected.png`.
